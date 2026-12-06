/**
 * Browser game shell: real-time loop on top of the fixed-tick sim, Focus (pause) and slow-motion,
 * keyboard/mouse input → Actions, recording of inputs for exact replay, side panels.
 */
import { ARJUNA, COMMANDER_PARTS, TICKS_PER_SECOND } from '../sim/config';
import { createChakraWorld } from '../sim/formation/chakra';
import { shotBlocker } from '../sim/player';
import type { ReplayLog } from '../sim/replay';
import { step } from '../sim/step';
import type { Action, Astra, CommanderPart, SimEvent, Unit, WorldState } from '../sim/types';
import { effectiveAtk } from '../sim/units';
import {
  boundingRings,
  distToPlayer,
  isAlive,
  isPassable,

  playerCorridor,
  ringCount,
} from '../sim/world';
import { computeView, draw, unitScreen, type Effect, type View } from '../render/canvas';

const TICK_MS = 1000 / TICKS_PER_SECOND;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Game {
  private world!: WorldState;
  private log!: ReplayLog;
  private view!: View;
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private queued: Action[] = [];
  private lastMove = { radial: 0, angular: 0 };
  private lastDefend = false;
  private selected: number | null = null;
  private effects: Effect[] = [];
  private paused = false;
  private slow = false;
  private acc = 0;
  private last = performance.now();
  private panelTimer = 0;

  constructor() {
    this.canvas = $('view');
    this.ctx = this.canvas.getContext('2d')!;
    this.bindInput();
    this.restart();
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
  }

  restart(): void {
    const seed = Number(($<HTMLInputElement>('seed')).value) || 1;
    const rings = Number(($<HTMLSelectElement>('rings')).value) || 7;
    this.world = createChakraWorld(seed, { rings });
    this.log = { version: 1, seed, config: { rings }, frames: [] };
    this.selected = null;
    this.effects = [];
    this.queued = [];
    this.lastMove = { radial: 0, angular: 0 };
    this.lastDefend = false;
    $('log').innerHTML = '';
    $('banner').hidden = true;
    this.setPaused(false);
    this.addLog({
      tick: 0,
      type: 'info',
      text: 'The Chakravyuh turns before you. The gate (green) stands open beside Jayadratha. Enter... if you dare.',
    });
    this.updatePanels();
  }

  private setPaused(p: boolean) {
    this.paused = p;
    $('focus').classList.toggle('on', p);
    $('focusTag').hidden = !p || !!this.world?.outcome;
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      const astras: Record<string, Astra> = { '1': 'agneya', '2': 'vayavya', '3': 'sammohana' };
      const parts: Record<string, CommanderPart> = { '7': 'charioteer', '8': 'bow', '9': 'wheel' };
      if (k === 'f') this.setPaused(!this.paused);
      else if (k === 'g') this.toggleSlow();
      else if (k === 'r') this.restart();
      else if (k === 'q') this.queue({ type: 'volley' });
      else if (k === 'e') this.queue({ type: 'charge' });
      else if (astras[k]) {
        const sel = this.selected !== null ? this.world.units[this.selected] : undefined;
        this.queue({ type: 'astra', astra: astras[k]!, ring: sel && isAlive(sel) ? sel.ring : undefined });
      } else if (parts[k] && this.selected !== null) this.queue({ type: 'disable', targetId: this.selected, part: parts[k]! });
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    this.canvas.addEventListener('mousedown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (this.canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (this.canvas.height / rect.height);
      let best: Unit | null = null;
      let bestD = 16;
      for (const u of this.world.units) {
        if (!isAlive(u)) continue;
        const s = unitScreen(this.world, this.view, u);
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bestD) {
          bestD = d;
          best = u;
        }
      }
      this.selected = best ? best.id : null;
      this.updatePanels();
    });

    $('restart').onclick = () => this.restart();
    $('focus').onclick = () => this.setPaused(!this.paused);
    $('slow').onclick = () => this.toggleSlow();
    $('saveReplay').onclick = () => this.saveReplay();
  }

  private toggleSlow() {
    this.slow = !this.slow;
    $('slow').classList.toggle('on', this.slow);
  }

  private queue(a: Action) {
    this.queued.push(a);
    if (this.paused) this.addLog({ tick: this.world.tick, type: 'info', text: `Planned: ${describe(a)} (runs when time resumes)` });
  }

  private nearestTargetable(): Unit | undefined {
    let best: Unit | undefined;
    let bestD = ARJUNA.range;
    for (const ri of boundingRings(this.world)) {
      for (const id of this.world.rings[ri]!.slots) {
        if (id < 0) continue;
        const u = this.world.units[id]!;
        const d = distToPlayer(this.world, u);
        if (d <= bestD) {
          bestD = d;
          best = u;
        }
      }
    }
    return best;
  }

  private collectActions(): Action[] {
    const k = this.keys;
    const actions: Action[] = [];
    const radial = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const angular = (k.has('a') || k.has('arrowleft') ? 1 : 0) - (k.has('d') || k.has('arrowright') ? 1 : 0);
    if (radial !== this.lastMove.radial || angular !== this.lastMove.angular) {
      actions.push({ type: 'move', radial: radial as -1 | 0 | 1, angular: angular as -1 | 0 | 1 });
      this.lastMove = { radial, angular };
    }
    const defend = k.has('shift');
    if (defend !== this.lastDefend) {
      actions.push({ type: 'defend', on: defend });
      this.lastDefend = defend;
    }
    if (k.has(' ') && this.world.player.cd.shoot === 0) {
      let target = this.selected !== null ? this.world.units[this.selected] : undefined;
      if (!target || shotBlocker(this.world, target)) target = this.nearestTargetable();
      if (target) actions.push({ type: 'shoot', targetId: target.id });
    }
    actions.push(...this.queued);
    this.queued = [];
    return actions;
  }

  private tickOnce(): void {
    const actions = this.collectActions();
    if (actions.length) this.log.frames.push({ tick: this.world.tick + 1, actions });
    const events = step(this.world, actions);
    for (const ev of events) this.handleEvent(ev);
    if (this.world.outcome) {
      const p = this.world.player;
      const banner = $('banner');
      banner.innerHTML =
        `${events.find((e) => e.type === 'outcome')?.text ?? ''}` +
        `<small>Time ${fmtTime(this.world.tick)} · Kills ${p.kills} · Deepest ring ${p.deepest} · Astras used ${this.world.intel.astrasUsed}<br>Press R to fight again (same seed = same formation).</small>`;
      banner.hidden = false;
      this.setPaused(true);
    }
  }

  private handleEvent(ev: SimEvent): void {
    if (ev.type === 'playerHit' || ev.type === 'playerAttack') {
      this.effects.push({ ev, ttl: 6 });
      return;
    }
    if (ev.type === 'blocked') {
      // throttle: blocked fires each tick while pushing against a closed ring
      if (this.world.tick % 15 !== 0) return;
    }
    if (ev.type === 'kill') return;
    this.addLog(ev);
  }

  private addLog(ev: SimEvent): void {
    if (!ev.text) return;
    const el = $('log');
    const d = document.createElement('div');
    d.className = ev.type;
    d.textContent = `[${fmtTime(ev.tick)}] ${ev.text}`;
    el.prepend(d);
    while (el.childElementCount > 120) el.lastElementChild!.remove();
  }

  private frame(now: number): void {
    const dt = Math.min(250, now - this.last);
    this.last = now;
    if (!this.paused && !this.world.outcome) {
      this.acc += dt * (this.slow ? 0.25 : 1);
      while (this.acc >= TICK_MS) {
        this.tickOnce();
        this.acc -= TICK_MS;
        this.effects = this.effects.filter((e) => --e.ttl > 0);
        if (this.world.outcome) break;
      }
    }
    this.resize();
    draw(this.ctx, this.world, this.view, this.selected, this.effects);
    if ((this.panelTimer -= dt) <= 0) {
      this.updatePanels();
      this.panelTimer = 150;
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  private resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.view = computeView(this.world, w, h);
  }

  private updatePanels(): void {
    const w = this.world;
    const p = w.player;
    const c = playerCorridor(w);
    const R = ringCount(w);
    const where = c === 0 ? (p.entered ? 'Outside, breaking free' : 'Outside the formation') : c === R ? 'The core chamber' : `Corridor between ring ${c} and ${c + 1}`;
    const gapIn = c < R ? isPassable(w, c, p.theta) : false;
    const gapOut = c > 0 ? isPassable(w, c - 1, p.theta) : true;
    $('status').innerHTML = `
      <div class="kv"><b>${where}</b><span class="muted">${fmtTime(w.tick)}</span></div>
      ${bar('HP', p.hp, ARJUNA.hp, '#d04030')}
      ${bar('Stamina', p.stamina, ARJUNA.stamina, '#d0b030')}
      ${bar('Chariot', p.chariot, ARJUNA.chariot, '#a07040')}
      <div class="kv"><span>Arrows ${p.arrows}</span><span>Kills ${p.kills}</span><span>Deepest ${p.deepest}/${R}</span></div>
      <div class="kv"><span>Astras: Agneya ${p.astras.agneya} · Vayavya ${p.astras.vayavya} · Sammohana ${p.astras.sammohana}</span></div>
      <div class="kv"><span>Gap inward: ${c < R ? (gapIn ? '<span class="ok">OPEN</span>' : '<span class="bad">closed</span>') : '-'}</span>
      <span>Gap outward: ${c > 0 ? (gapOut ? '<span class="ok">OPEN</span>' : '<span class="bad">closed</span>') : '-'}</span></div>
      <div class="kv"><span>${w.coreDefeated ? '<span class="ok">Duryodhana defeated: now break out!</span>' : 'Goal: defeat Duryodhana at the core, then escape'}</span></div>`;

    const sel = this.selected !== null ? w.units[this.selected] : undefined;
    if (!sel || !isAlive(sel)) {
      $('inspector').innerHTML = '<span class="muted">Click a warrior to inspect or target it.</span>';
    } else {
      const cmd = sel.commander ? w.commanders.find((x) => x.id === sel.commander) : undefined;
      const block = shotBlocker(w, sel);
      $('inspector').innerHTML = `
        <div class="kv"><b>${cmd ? cmd.name : cap(sel.kind)}</b><span>Ring ${w.rings[sel.ring]!.isCore ? 'core' : sel.ring + 1}</span></div>
        ${bar('HP', sel.hp, sel.maxHp, '#d04030')}
        ${bar('Morale', sel.morale, 100, '#60a0d0')}
        <div class="kv"><span>Attack ${effectiveAtk(w, sel).toFixed(1)} · Range ${sel.range}</span><span>${sel.stunned > 0 ? 'stunned' : sel.state}</span></div>
        <div>${block ? `<span class="bad">Can't hit: ${block}</span>` : '<span class="ok">In your line of fire</span>'}</div>
        ${cmd ? `<div>Mode: <b>${cmd.mode}</b> · Charioteer ${partTxt(cmd.parts.charioteer, COMMANDER_PARTS.charioteer.hp)} · Bow ${cmd.bowDisabledTicks > 0 ? '<span class="bad">cut</span>' : partTxt(cmd.parts.bow, COMMANDER_PARTS.bow.hp)} · Wheel ${partTxt(cmd.parts.wheel, COMMANDER_PARTS.wheel.hp)}</div>
        <div class="muted">${FLAWS[cmd.id]}</div>` : ''}`;
    }

    const rows = w.rings
      .filter((r) => !r.isCore)
      .map((r) => {
        const alive = r.slots.filter((id) => id >= 0).length;
        const cmd = w.commanders.find((x) => x.ring === r.index && isAlive(w.units[x.unitId]!));
        const tags = [
          r.sealed && 'sealed',
          r.tightened > 0 && 'tight',
          r.focusFire > 0 && 'focus-fire',
          r.frozen > 0 && 'frozen',
          r.starved && 'starved',
          r.gateOpen && 'gate open',
        ].filter(Boolean).join(', ');
        const here = boundingRings(w).includes(r.index) ? 'here' : '';
        return `<tr class="${here}"><td>${r.index + 1}</td><td>${alive}/${r.slotCount}</td><td>${r.reserves}</td><td>${cmd ? cmd.name : '-'}</td><td class="muted">${tags}</td></tr>`;
      })
      .join('');
    $('ringInfo').innerHTML = `<table><tr class="muted"><th>Ring</th><th>Held</th><th>Rsv</th><th>Commander</th><th>State</th></tr>${rows}</table>`;
  }

  private saveReplay(): void {
    const blob = new Blob([JSON.stringify(this.log)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chakravyuh-seed${this.log.seed}-t${this.world.tick}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

const FLAWS: Record<string, string> = {
  jayadratha: 'Holds the gate; never leaves it.',
  shalya: 'Whips his ring to carry gaps away, but his horses tire and the ring stalls.',
  kripa: 'Steady and calming, but slow to decide and never sends help.',
  karna: 'Proud: provoke him and he leaves his post to duel. His wheel can be broken.',
  ashwatthama: 'Grows stronger over time. Rages if a commander falls nearby.',
  drona: 'Predicts your next breach from your pattern. Feints can mislead him.',
  duryodhana: 'The king. Panics on heavy losses and pulls reserves inward.',
};

function bar(label: string, v: number, max: number, color: string): string {
  const pct = Math.max(0, Math.min(100, (v / max) * 100));
  return `<div class="kv"><span>${label}</span><span class="muted">${Math.max(0, Math.round(v))}/${max}</span></div><div class="bar"><i style="width:${pct}%;background:${color}"></i></div>`;
}
function partTxt(v: number, max: number) {
  return v <= 0 ? '<span class="bad">disabled</span>' : `${Math.round((v / max) * 100)}%`;
}
function cap(s: string) {
  return s[0]!.toUpperCase() + s.slice(1);
}
function fmtTime(tick: number) {
  const s = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function describe(a: Action): string {
  switch (a.type) {
    case 'astra':
      return `${a.astra}astra`;
    case 'disable':
      return `target ${a.part}`;
    default:
      return a.type;
  }
}

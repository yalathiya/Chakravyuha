/**
 * Browser game shell: real-time loop on top of the fixed-tick sim, Focus (pause) and slow-motion,
 * keyboard/mouse input → Actions, recording of inputs for exact replay, side panels.
 */
import { ARJUNA, COMMANDER_PARTS, DIFFICULTY, TICKS_PER_SECOND, type Difficulty } from '../sim/config';
import { autoTarget, breachInfo, kingIfInRange, type BreachInfo } from './assist';
import { TUTORIAL_STEPS, type TutorialFlags } from './tutorial';
import { createChakraWorld } from '../sim/formation/chakra';
import { shotBlocker } from '../sim/player';
import type { ReplayLog } from '../sim/replay';
import { step } from '../sim/step';
import type { Action, Astra, CommanderPart, SimEvent, Unit, WorldState } from '../sim/types';
import { effectiveAtk } from '../sim/units';
import { angDiff } from '../sim/geometry';
import {
  boundingRings,
  distToPlayer,
  isAlive,
  isPassable,
  nearestSlot,
  slotAngle,

  playerCorridor,
  ringCount,
} from '../sim/world';
import { computeView, draw, unitScreen, type Effect, type View } from '../render/canvas';

const TICK_MS = 1000 / TICKS_PER_SECOND;

interface KeyDef {
  key: string;
  cap: string;
  label: string;
  hold?: boolean;
  tip?: string;
}
const KEY_GROUPS: { title: string; keys: KeyDef[] }[] = [
  { title: 'Move', keys: [
    { key: 'w', cap: 'W / ↑', label: 'Advance', hold: true, tip: 'W or Up arrow: move toward the centre (crosses a ring where there is a gap)' },
    { key: 's', cap: 'S / ↓', label: 'Fall back', hold: true, tip: 'S or Down arrow: move outward' },
    { key: 'a', cap: 'A / ←', label: 'Left', hold: true, tip: 'A or Left arrow: move left along your corridor' },
    { key: 'd', cap: 'D / →', label: 'Right', hold: true, tip: 'D or Right arrow: move right along your corridor' },
  ] },
  { title: 'Fight', keys: [
    { key: ' ', cap: 'Space', label: 'Shoot', hold: true, tip: 'Shoot the selected warrior, or the red targets ahead (the breach)' },
    { key: 'x', cap: 'X', label: 'Shoot back', hold: true, tip: 'Shoot the warrior on the ring BEHIND you who is hurting you most' },
    { key: 'q', cap: 'Q', label: 'Volley' },
    { key: 'e', cap: 'E', label: 'Charge' },
    { key: 'shift', cap: 'Shift', label: 'Defend', hold: true, tip: 'Block: about a third of the damage from every direction, stamina recovers faster. You cannot attack while defending.' },
  ] },
  { title: 'Astras (1 use each)', keys: [
    { key: '1', cap: '1', label: 'Agneya', tip: 'Fire sweeps a wide arc of one ring: heavy damage and a morale shock' },
    { key: '2', cap: '2', label: 'Vayavya', tip: 'Storm wind: the two rings around you stop turning for a while, nearby warriors are stunned' },
    { key: '3', cap: '3', label: 'Sammohana', tip: 'Stupor: every warrior near you is stunned (no attacks, cannot close ranks)' },
  ] },
  { title: 'Selected commander', keys: [
    { key: '7', cap: '7', label: 'Charioteer' },
    { key: '8', cap: '8', label: 'Bow' },
    { key: '9', cap: '9', label: 'Wheel' },
  ] },
  { title: 'Time', keys: [
    { key: 'f', cap: 'F', label: 'Pause' },
    { key: 'g', cap: 'G', label: 'Slow-mo' },
    { key: 'r', cap: 'R', label: 'Restart' },
  ] },
];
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
  /** Floating damage numbers over Arjuna. */
  private floaters: { text: string; age: number; dx: number }[] = [];
  private dmgAccum = 0;
  private paused = false;
  private slow = false;
  private acc = 0;
  private last = performance.now();
  private panelTimer = 0;
  private mode: 'battle' | 'tutorial' = 'battle';
  private tutStep = 0;
  private tutFlags: TutorialFlags = { pauseToggles: 0, defendTicks: 0, thrownBack: 0, next: false };
  private lastThrownTick = -999;
  /** Recent damage dealt to Arjuna, by attacker unit id (for "shoot back" and hints). */
  private hitsBy = new Map<number, { tick: number; dmg: number }>();
  private tutRendered = '';

  constructor() {
    this.canvas = $('view');
    this.ctx = this.canvas.getContext('2d')!;
    this.bindInput();
    this.restart();
    this.resize();
    if (location.hash !== '#play') this.showIntro(); // #play skips the intro (handy for testing)
    requestAnimationFrame((t) => this.frame(t));
    if (import.meta.env.DEV) (window as unknown as { __chakra: Game }).__chakra = this; // for automated playtests
  }

  restart(): void {
    const seed = Number(($<HTMLInputElement>('seed')).value) || 1;
    const rings = Number(($<HTMLSelectElement>('rings')).value) || 7;
    const diff = ($<HTMLSelectElement>('difficulty')).value as Difficulty;
    const overrides = this.mode === 'tutorial' ? { ...DIFFICULTY.learning } : { ...DIFFICULTY[diff], rings };
    this.world = createChakraWorld(seed, overrides);
    this.log = { version: 1, seed, config: overrides, frames: [] };
    this.tutStep = 0;
    this.tutFlags = { pauseToggles: 0, defendTicks: 0, thrownBack: 0, next: false };
    this.lastThrownTick = -999;
    this.tutRendered = '';
    this.hitsBy.clear();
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
    if (this.mode === 'tutorial') this.setPaused(true); // first tutorial step is read-then-Next
  }

  /** Start the tutorial or a battle (from the intro card or the side panel). */
  private startMode(mode: 'battle' | 'tutorial'): void {
    this.mode = mode;
    $('intro').hidden = true;
    this.restart();
    this.canvas.focus();
  }

  private showIntro(): void {
    $('intro').hidden = false;
    this.setPaused(true);
  }

  private setPaused(p: boolean) {
    this.paused = p;
    $('focus').classList.toggle('on', p);
    $('focusTag').hidden = true;
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      if (!$('intro').hidden) {
        if (k === 'enter') this.startMode('tutorial');
        return;
      }
      this.keys.add(k);
      this.press(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    this.bindActionBar();
    $('startBtn').onclick = () => this.startMode('battle');
    $('tutBtn').onclick = () => this.startMode('tutorial');
    $('tutSideBtn').onclick = () => this.startMode('tutorial');
    $('battleBtn').onclick = () => this.startMode('battle');
    $('tutorial').addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).id;
      if (id === 'tutNext') {
        this.tutFlags.next = true;
        this.setPaused(false);
        this.updatePanels();
      } else if (id === 'tutSkip') this.startMode('battle');
    });
    $('howBtn').onclick = () => this.showIntro();
    this.bindMouse();
    // A clicked button must not keep focus, or Space/Enter would press it again.
    document.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const b = t.closest('button');
      if (b) (b as HTMLElement).blur();
    });
  }

  /** One-shot key effects (held keys like W/A/S/D/Space/Shift are read every tick from this.keys). */
  private press(k: string): void {
      const astras: Record<string, Astra> = { '1': 'agneya', '2': 'vayavya', '3': 'sammohana' };
      const parts: Record<string, CommanderPart> = { '7': 'charioteer', '8': 'bow', '9': 'wheel' };
      if (k === 'f') {
        this.setPaused(!this.paused);
        if (this.mode === 'tutorial') this.tutFlags.pauseToggles++;
      }
      else if (k === 'g') this.toggleSlow();
      else if (k === 'r') this.restart();
      else if (k === 'q') this.queue({ type: 'volley' });
      else if (k === 'e') this.queue({ type: 'charge' });
      else if (astras[k]) {
        const sel = this.selected !== null ? this.world.units[this.selected] : undefined;
        this.queue({ type: 'astra', astra: astras[k]!, ring: sel && isAlive(sel) ? sel.ring : undefined });
      } else if (parts[k] && this.selected !== null) this.queue({ type: 'disable', targetId: this.selected, part: parts[k]! });
  }

  private bindMouse(): void {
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
    $('focus').onclick = () => this.press('f');
    $('slow').onclick = () => this.toggleSlow();
    $('saveReplay').onclick = () => this.saveReplay();
  }

  private bindActionBar(): void {
    const bar = $('actionbar');
    bar.innerHTML = KEY_GROUPS.map(
      (g) =>
        `<div class="group"><div class="gtitle">${g.title}</div><div class="gkeys">${g.keys
          .map((k) => `<button class="key" title="${k.tip ?? k.label}" data-key="${k.key}"${k.hold ? ' data-hold="1"' : ''}><kbd>${k.cap}</kbd><span>${k.label}</span><i class="cd"></i></button>`)
          .join('')}</div></div>`,
    ).join('');
    bar.querySelectorAll<HTMLButtonElement>('button.key').forEach((b) => {
      const k = b.dataset.key!;
      if (b.dataset.hold) {
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.keys.add(k); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => this.keys.delete(k));
      } else {
        b.addEventListener('click', () => this.press(k));
      }
    });
  }

  private updateActionBar(): void {
    const w = this.world;
    const p = w.player;
    const sel = this.selected !== null ? w.units[this.selected] : undefined;
    const cmd = sel && isAlive(sel) && sel.commander ? w.commanders.find((c) => c.id === sel.commander) : undefined;
    const astraKey: Record<string, Astra> = { '1': 'agneya', '2': 'vayavya', '3': 'sammohana' };
    const partKey: Record<string, CommanderPart> = { '7': 'charioteer', '8': 'bow', '9': 'wheel' };
    $('actionbar').querySelectorAll<HTMLButtonElement>('button.key').forEach((b) => {
      const k = b.dataset.key!;
      let cd = 0;
      let disabled = false;
      let on = this.keys.has(k);
      let badge = '';
      if (k === ' ') cd = p.cd.shoot / ARJUNA.shoot.cd;
      if (k === 'q') { cd = p.cd.volley / ARJUNA.volley.cd; disabled = p.arrows < ARJUNA.volley.arrows || p.stamina < ARJUNA.volley.stamina; }
      if (k === 'e') { cd = p.cd.charge / ARJUNA.charge.cd; disabled = p.stamina < ARJUNA.charge.stamina || p.chariot < ARJUNA.damagedChariotThreshold; }
      if (k === 'shift') on = p.defending;
      if (astraKey[k]) { const n = p.astras[astraKey[k]!]; disabled = n <= 0; badge = n > 0 ? '×' + n : 'used'; }
      if (partKey[k]) { disabled = !cmd || cmd.parts[partKey[k]!] <= 0; cd = cmd ? p.cd.disable / ARJUNA.disable.cd : 0; }
      if (k === 'f') on = this.paused;
      if (k === 'g') on = this.slow;
      b.classList.toggle('on', on);
      b.disabled = disabled;
      (b.querySelector('.cd') as HTMLElement).style.width = `${Math.max(0, Math.min(1, cd)) * 100}%`;
      const span = b.querySelector('span')!;
      const base = KEY_GROUPS.flatMap((g) => g.keys).find((d) => d.key === k)!.label;
      span.textContent = badge ? `${base} ${badge}` : base;
    });
    $('actionbar').querySelector('.group:nth-child(4) .gtitle')!.textContent = cmd ? `Target: ${cmd.name}` : 'Select a commander (click)';
  }

  /** What should the player consider right now? Reads the sim; never changes it. */
  private computeHint(b: BreachInfo | null): string {
    const w = this.world;
    const p = w.player;
    if (w.outcome) return 'The battle is over. Press <kbd>R</kbd> to fight again.';
    if (this.paused) return 'Time is paused: look, plan, queue actions. Press <kbd>F</kbd> to resume.';
    // One danger tip at a time (low HP matters most).
    let lowHp = '';
    if (p.hp < w.config.arjunaHp * 0.35) {
      const astra = p.astras.sammohana > 0 ? ' Use an astra: <kbd>3</kbd> Sammohana stuns everyone near you.' : p.astras.agneya > 0 ? ' Use an astra: <kbd>1</kbd> Agneya burns the ring ahead.' : '';
      lowHp = `<b class="bad">Low HP! Health never recovers.</b> Finish quickly; defend (<kbd>Shift</kbd>) only while crossing or waiting.${astra}<br>`;
    } else if (this.hitFromBehind() && !p.crossing) {
      lowHp = '<b style="color:#ff9a30">Hit from behind!</b> Hold <kbd>X</kbd> to shoot back. <br>';
    }
    const R = ringCount(w);
    const c = playerCorridor(w);
    if (p.defending && (this.keys.has(' ') || this.keys.has('x'))) {
      return '<b class="bad">You cannot shoot while defending.</b> Release <kbd>Shift</kbd> to attack (your shield goes down).';
    }
    if (p.crossing) {
      const key = p.crossing.inward ? 'W' : 'S';
      return `Driving through ring ${p.crossing.ring + 1}... keep holding <kbd>${key}</kbd>. <b>Tip:</b> hold <kbd>Shift</kbd> as well to take less damage while you cross (you can't turn or shoot now anyway).`;
    }
    if (!p.entered) {
      const ring = w.rings[0]!;
      const gate = slotAngle(ring, ring.gateSlots[Math.floor(ring.gateSlots.length / 2)]!);
      const d = angDiff(p.theta, gate);
      if (Math.abs(d) > 0.03) return `Line up with the <b class="ok">green gate</b>: hold <kbd>${d > 0 ? 'D' : 'A'}</kbd> (it is to your ${d > 0 ? 'right' : 'left'}).`;
      return 'You face the open gate. Hold <kbd>W</kbd> to enter the Chakravyuh. It will close behind you.';
    }
    if (w.coreDefeated && c === 0) return lowHp + 'You are out of the rings! Hold <kbd>S</kbd> to break free.';
    if (!w.coreDefeated && c === R) {
      return kingIfInRange(w)
        ? lowHp + '<b>Duryodhana is in range!</b> Hold <kbd>Space</kbd> to strike him down.'
        : lowHp + 'The core chamber! Hold <kbd>W</kbd> to close in on <b>Duryodhana</b> (centre) until he is in range.';
    }
    if (!b) return lowHp;
    const goal = b.outward ? '<b>Duryodhana is dead: fight your way OUT.</b> ' : '';
    const n = b.targets.length;
    switch (b.status) {
      case 'closed':
        return lowHp + goal + `Ring ${b.ring + 1} is <b class="bad">closed</b> here. Hold <kbd>Space</kbd> to shoot the <b class="bad">${n} red target${n === 1 ? '' : 's'}</b> (in order), or <kbd>Q</kbd> to volley.`;
      case 'trap':
        return lowHp + goal + '<b style="color:#ff9a30">Orange gap:</b> reinforcements arrive before you could get through. Hold <kbd>Shift</kbd> to defend while you wait, or move <kbd>A</kbd>/<kbd>D</kbd> to another spot.';
      case 'guarded':
        return lowHp + goal + `Gap open, but <b class="bad">${n} neighbour${n === 1 ? '' : 's'}</b> can close it while you cross. Keep shooting (<kbd>Space</kbd>/<kbd>Q</kbd>), or risk it with <kbd>${b.key}</kbd>.`;
      case 'open':
        return lowHp + goal + `<b class="ok">Breach open!</b> Hold <kbd>${b.key}</kbd> now to cross ring ${b.ring + 1}.`;
    }
  }

  /** Advance and render the tutorial card. */
  private updateTutorial(b: BreachInfo | null): void {
    const card = $('tutorial');
    if (this.mode !== 'tutorial') {
      card.hidden = true;
      return;
    }
    const sel = this.selected !== null ? this.world.units[this.selected] : undefined;
    const ctx = { world: this.world, breach: b, selected: sel && isAlive(sel) ? sel : undefined, flags: this.tutFlags };
    let step = TUTORIAL_STEPS[this.tutStep];
    while (step && step.done(ctx)) {
      this.tutStep++;
      this.tutFlags.next = false;
      step = TUTORIAL_STEPS[this.tutStep];
      if (step?.manual) this.setPaused(true);
    }
    const thrown = this.world.tick - this.lastThrownTick < 60;
    const key = `${this.tutStep}|${thrown}`;
    if (key === this.tutRendered) {
      const live = document.getElementById('tutLive');
      if (live) live.innerHTML = step?.manual ? '' : this.computeHint(b);
      return;
    }
    this.tutRendered = key;
    card.hidden = false;
    if (!step) {
      card.innerHTML = `<div class="tstep">Tutorial complete</div><h3>Well fought, Arjuna!</h3>
        <p>Now try a real battle: choose a difficulty on the right and press <b>New battle</b>.</p>
        <button id="tutSkip">Play a battle</button>`;
      return;
    }
    card.innerHTML = `<div class="tstep">Tutorial · step ${this.tutStep + 1} of ${TUTORIAL_STEPS.length}</div>
      <h3>${step.title}</h3><p>${step.text}</p>
      <div id="tutLive">${step.manual ? '' : this.computeHint(b)}</div>
      ${thrown ? '<p class="warn">Thrown back! The gap closed while you crossed. Shoot the red targets again to widen the breach, then drive through again.</p>' : ''}
      <div class="tbtns">${step.manual ? '<button id="tutNext">Next ▶</button>' : '<span class="muted">Do it to continue…</span>'}
      <button id="tutSkip" class="ghost">Skip tutorial</button></div>`;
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
    // Arjuna is drawn at the bottom of the screen: increasing angle appears to his right.
    const angular = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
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
      if (!target || shotBlocker(this.world, target)) target = autoTarget(this.world, this.assistOn());
      if (target) actions.push({ type: 'shoot', targetId: target.id });
    } else if (k.has('x') && this.world.player.cd.shoot === 0) {
      const target = this.rearTarget();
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
    if (this.mode === 'tutorial' && this.world.player.defending) this.tutFlags.defendTicks++;
    for (const ev of events) this.handleEvent(ev);
    if (this.world.outcome) {
      const p = this.world.player;
      const banner = $('banner');
      banner.innerHTML =
        `${events.find((e) => e.type === 'outcome')?.text ?? ''}` +
        `<small>Time ${fmtTime(this.world.tick)} · Kills ${p.kills} · Deepest ring ${p.deepest} · Astras used ${this.world.intel.astrasUsed}<br>${this.mode === 'tutorial' ? 'Press R to repeat the tutorial, or New battle (right panel) for a real fight.' : 'Press R to fight again (same seed = same formation).'}</small>`;
      banner.hidden = false;
      this.setPaused(true);
    }
  }

  /** The ring behind Arjuna (outer side of his corridor), or -1. Inward-bound he came through it. */
  private rearRing(): number {
    const c = playerCorridor(this.world);
    if (!this.world.player.entered || c === 0) return -1;
    return this.world.coreDefeated ? (c < ringCount(this.world) ? c : -1) : c - 1;
  }

  /** "Shoot back": the warrior on the ring behind who hurt Arjuna most recently, else the nearest one there. */
  private rearTarget(): Unit | undefined {
    const w = this.world;
    const ri = this.rearRing();
    if (ri < 0) return undefined;
    let best: Unit | undefined;
    let bestScore = -Infinity;
    for (const id of w.rings[ri]!.slots) {
      if (id < 0) continue;
      const u = w.units[id]!;
      if (shotBlocker(w, u)) continue;
      const h = this.hitsBy.get(id);
      const recentDmg = h && w.tick - h.tick < 40 ? h.dmg : 0;
      const score = recentDmg * 10 - distToPlayer(w, u);
      if (score > bestScore) {
        bestScore = score;
        best = u;
      }
    }
    return best;
  }

  /** Is the ring behind dealing a real share (≥ 30%) of the damage Arjuna took in the last ~2 seconds? */
  private hitFromBehind(): boolean {
    const w = this.world;
    const ri = this.rearRing();
    if (ri < 0) return false;
    let rear = 0;
    let total = 0;
    for (const [id, h] of this.hitsBy) {
      if (w.tick - h.tick >= 20) continue;
      total += h.dmg;
      if (w.units[id]!.ring === ri) rear += h.dmg;
    }
    return rear > 2 && rear >= total * 0.3;
  }

  /** Damage taken is summed and shown as floating red numbers rising from Arjuna (every half second). */
  private drawFloaters(dt: number): void {
    if (!this.paused && this.world.tick % 5 === 0 && this.dmgAccum >= 1) {
      this.floaters.push({ text: '-' + Math.round(this.dmgAccum), age: 0, dx: (this.floaters.length % 3) * 14 - 14 });
      this.dmgAccum = 0;
    }
    const ctx = this.ctx;
    const p = this.world.player;
    // Arjuna is always drawn straight below the centre.
    const sx = this.view.cx;
    const sy = this.view.cy + p.r * this.view.scale;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px system-ui';
    for (const f of this.floaters) {
      if (!this.paused) f.age += dt;
      const k = f.age / 1200;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeText(f.text, sx + 26 + f.dx, sy - 20 - k * 40);
      ctx.fillStyle = '#ff6040';
      ctx.fillText(f.text, sx + 26 + f.dx, sy - 20 - k * 40);
    }
    ctx.restore();
    this.floaters = this.floaters.filter((f) => f.age < 1200);
  }

  /** Assists (target markers, smart auto-aim) are on in the tutorial and on Easy/Normal; off on Hard. */
  private assistOn(): boolean {
    return this.mode === 'tutorial' || ($<HTMLSelectElement>('difficulty')).value !== 'hard';
  }

  /** Big centre-screen announcement for key moments. */
  private toast(text: string, kind: 'good' | 'bad' | 'info' = 'info'): void {
    const el = $('toast');
    el.textContent = text;
    el.className = '';
    void el.offsetWidth; // restart the CSS animation
    el.className = 'show ' + kind;
  }

  private fx(cls: 'shake' | 'hurt'): void {
    const el = $('stage');
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  private handleEvent(ev: SimEvent): void {
    if (ev.type === 'playerHit' || ev.type === 'playerAttack') {
      this.effects.push({ ev, ttl: 6 });
      if (ev.type === 'playerHit' && (ev.amount ?? 0) >= 6) this.fx('hurt');
      if (ev.type === 'playerHit') this.dmgAccum += ev.amount ?? 0;
      if (ev.type === 'playerHit' && ev.from !== undefined && ev.from >= 0) {
        const prev = this.hitsBy.get(ev.from);
        const recent = prev && ev.tick - prev.tick < 30 ? prev.dmg : 0;
        this.hitsBy.set(ev.from, { tick: ev.tick, dmg: recent + (ev.amount ?? 0) });
      }
      return;
    }
    const t = ev.text ?? '';
    if (ev.type === 'cross') {
      const m = t.match(/ring (d+)/);
      if (t.includes('through')) this.toast(`RING ${m?.[1]} BROKEN!`, 'good');
      else this.toast(`Out of ring ${m?.[1]}`, 'good');
    } else if (ev.type === 'commander') this.toast(t, t.includes('falls') || t.includes('fallen') || t.includes('stranded') || t.includes('cut') || t.includes('cannot move') ? 'good' : 'info');
    else if (ev.type === 'astra') this.toast(t.split('!')[0] + '!', 'info');
    else if (ev.type === 'order' && /leaves his post|panics|rages/.test(t)) this.toast(t, 'bad');
    else if (ev.type === 'blocked' && t.includes('thrown back')) {
      this.fx('shake');
      this.toast('Thrown back! The gap closed.', 'bad');
    }
    if (ev.type === 'blocked' && ev.text?.includes('thrown back')) {
      this.tutFlags.thrownBack++;
      this.lastThrownTick = ev.tick;
    } else if (ev.type === 'blocked') {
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
    const b = this.assistOn() && !this.world.outcome ? breachInfo(this.world) : null;
    draw(this.ctx, this.world, this.view, this.selected, this.effects, b ? b.targets : []);
    this.drawFloaters(dt);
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
    const top = ($('hint').offsetHeight + 16) * dpr;
    const bottom = ($('actionbar').offsetHeight + 34) * dpr;
    this.view = computeView(this.world, w, h, top, bottom);
  }

  private updatePanels(): void {
    const w = this.world;
    const p = w.player;
    const c = playerCorridor(w);
    const R = ringCount(w);
    const where = c === 0 ? (p.entered ? 'Outside, breaking free' : 'Outside the formation') : c === R ? 'The core chamber' : `Corridor between ring ${c} and ${c + 1}`;
    const gapIn = c < R ? isPassable(w, c, p.theta) : false;
    const gapOut = c > 0 ? isPassable(w, c - 1, p.theta) : true;
    this.updateActionBar();
    const breach = breachInfo(this.world);
    this.updateTutorial(breach);
    $('hint').hidden = this.mode === 'tutorial' && !this.world.outcome;
    $('hint').innerHTML = this.computeHint(breach);
    $('status').innerHTML = `
      <div class="kv"><b>${where}</b><span class="muted">${fmtTime(w.tick)}</span></div>
      ${bar('HP (health)', p.hp, w.config.arjunaHp, '#d04030', TERMS.hp)}
      ${bar('Stamina', p.stamina, ARJUNA.stamina, '#d0b030', TERMS.stamina)}
      ${bar('Chariot', p.chariot, ARJUNA.chariot, '#a07040', TERMS.chariot)}
      <div class="kv"><span title="${TERMS.arrows}">Arrows ${p.arrows}</span><span title="Warriors you have killed">Kills ${p.kills}</span><span title="How many rings you have broken through">Rings broken ${p.deepest}/${R}</span></div>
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
        ${bar('HP (health)', sel.hp, sel.maxHp, '#d04030', 'This warrior\x27s health. At 0 he dies and leaves a gap in his ring.')}
        ${bar('Morale', sel.morale, 100, '#60a0d0', TERMS.morale)}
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
    $('ringInfo').innerHTML = `<table><tr class="muted"><th title="Ring number, 1 = outermost">Ring</th><th title="Warriors standing in the ring / places in the ring">Held</th><th title="${TERMS.reserves}">Rsv</th><th title="${TERMS.maharathi}">Commander</th><th title="${TERMS.states}">State</th></tr>${rows}</table>`;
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

/** Plain-language explanations of game terms (tooltips, glossary). */
export const TERMS = {
  hp: 'HP = Hit Points = health. Every arrow or blow that hits you lowers it. It does not recover. At 0, Arjuna falls and the battle is lost.',
  stamina: 'Stamina = energy. Every shot, volley and charge uses some. It recovers slowly, and faster while defending. With too little you cannot attack.',
  chariot: 'Your chariot\x27s condition. It is damaged by hits and charges. Below 30 your chariot moves at half speed and cannot charge.',
  arrows: 'Arrows left in your quiver. A shot uses 1, a volley 8, a disabling shot 3.',
  morale: 'Morale = courage (0-100). It drops when nearby comrades die and rises near a commander. Below 30 a warrior fights at half strength and will not close gaps; below 12 he may flee, leaving a gap.',
  reserves: 'Reserves = fresh warriors waiting behind this ring. They step in to refill empty places. When a ring runs out of reserves, its gaps stay open.',
  maharathi: 'Maharathi = a great chariot-warrior commanding a ring. Each reacts to how you fight and has a weakness.',
  states: 'sealed: you passed it, so it closes faster. tight: a commander ordered faster refills. focus-fire: archers hit harder. frozen: stopped turning (Vayavyastra). starved: no more refills. gate open: the way in.',
};

const FLAWS: Record<string, string> = {
  jayadratha: 'Holds the gate; never leaves it.',
  shalya: 'Whips his ring to carry gaps away, but his horses tire and the ring stalls.',
  kripa: 'Steady and calming, but slow to decide and never sends help.',
  karna: 'Proud: provoke him and he leaves his post to duel. His wheel can be broken.',
  ashwatthama: 'Grows stronger over time. Rages if a commander falls nearby.',
  drona: 'Predicts your next breach from your pattern. Feints can mislead him.',
  duryodhana: 'The king. Panics on heavy losses and pulls reserves inward.',
};

function bar(label: string, v: number, max: number, color: string, tip = ''): string {
  const pct = Math.max(0, Math.min(100, (v / max) * 100));
  return `<div class="kv" title="${tip}"><span>${label}${tip ? ' <i class="q">?</i>' : ''}</span><span class="muted">${Math.max(0, Math.round(v))}/${max}</span></div><div class="bar"><i style="width:${pct}%;background:${color}"></i></div>`;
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

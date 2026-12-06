/** Canvas renderer. Reads the world, never changes it. Placeholder visuals; art comes later. */
import { ARJUNA, UNIT_STATS, crossTicks } from '../sim/config';
import type { SimEvent, Unit, WorldState } from '../sim/types';
import {
  boundingRings,
  isAlive,
  isPassable,
  playerCorridor,
  slotAngle,
  unitAngle,
} from '../sim/world';

export interface View {
  cx: number;
  cy: number;
  scale: number;
  /** Camera rotation: keeps Arjuna at the bottom of the screen, facing the centre. */
  rot: number;
}

export interface Effect {
  ev: SimEvent;
  ttl: number;
}

/**
 * Arjuna's on-screen heading (canvas radians: 0 = right, -PI/2 = up). He faces the way he moves:
 * up = toward the centre, down = outward, sideways along the ring. Standing still, he faces his goal
 * (the centre, or the way out once Duryodhana has fallen). Smoothed so he turns rather than snaps.
 * Render-only state.
 */
let facing = -Math.PI / 2;
function arjunaFacing(world: WorldState): number {
  const p = world.player;
  let dx = p.crossing ? 0 : p.intentAngular;
  let dy = p.crossing ? (p.crossing.inward ? -1 : 1) : -p.intentRadial;
  if (dx === 0 && dy === 0) dy = world.coreDefeated ? 1 : -1;
  const target = Math.atan2(dy, dx);
  let d = target - facing;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  facing += d * 0.25;
  return facing;
}

const KIND_COLOR: Record<Unit['kind'], string> = {
  foot: '#c9b37e',
  archer: '#7ea6c9',
  elephant: '#9a948a',
  ratha: '#d08070',
  maharathi: '#f0c040',
};

/** padTop/padBottom: screen space reserved for the hint line and the key bar. */
export function computeView(world: WorldState, w: number, h: number, padTop = 0, padBottom = 0): View {
  const extent = world.config.outerRadius + 62;
  const avail = Math.max(100, h - padTop - padBottom);
  return {
    cx: w / 2,
    cy: padTop + avail / 2,
    scale: Math.min(w, avail) / 2 / extent,
    rot: -Math.PI / 2 - world.player.theta,
  };
}

export function toScreen(v: View, r: number, a: number): { x: number; y: number } {
  const t = a + v.rot;
  return { x: v.cx + r * Math.cos(t) * v.scale, y: v.cy - r * Math.sin(t) * v.scale };
}

export function unitScreen(world: WorldState, v: View, u: Unit) {
  return toScreen(v, world.rings[u.ring]!.radius, unitAngle(world, u));
}

export function draw(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  v: View,
  selectedId: number | null,
  effects: Effect[],
  /** Breach targets to mark (in shooting order). */
  targets: number[] = [],
): void {
  const CROSS_TICKS = crossTicks(world.config);
  const { width, height } = ctx.canvas;
  ctx.fillStyle = '#17130e';
  ctx.fillRect(0, 0, width, height);

  const p = world.player;
  const corridor = playerCorridor(world);
  const bounds = boundingRings(world);

  // Corridor highlight
  if (corridor > 0) {
    const outerR = world.rings[corridor - 1]!.radius;
    const innerR = world.rings[corridor]!.radius;
    ctx.beginPath();
    ctx.arc(v.cx, v.cy, outerR * v.scale, 0, Math.PI * 2);
    ctx.arc(v.cx, v.cy, innerR * v.scale, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(240, 192, 96, 0.05)';
    ctx.fill();
  }

  // Ring lines
  for (const ring of world.rings) {
    ctx.beginPath();
    ctx.arc(v.cx, v.cy, ring.radius * v.scale, 0, Math.PI * 2);
    ctx.strokeStyle = bounds.includes(ring.index) ? 'rgba(240,200,120,0.35)' : 'rgba(200,170,120,0.12)';
    ctx.lineWidth = ring.sealed ? 2 : 1;
    ctx.setLineDash(ring.sealed ? [] : [4, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Empty slots: gate (green), pending refill (grey)
  for (const ring of world.rings) {
    if (ring.isCore) continue;
    for (let k = 0; k < ring.slotCount; k++) {
      if (ring.slots[k]! >= 0) continue;
      const s = toScreen(v, ring.radius, slotAngle(ring, k));
      const gate = ring.gateOpen && ring.gateSlots.includes(k);
      ctx.beginPath();
      ctx.arc(s.x, s.y, gate ? 5 : 3, 0, Math.PI * 2);
      const closingSoon = !gate && !ring.starved && ring.reserves > 0 && ring.refill[k]! >= 0 && ring.refill[k]! <= CROSS_TICKS;
      ctx.strokeStyle = gate ? '#60d060' : closingSoon ? '#ff9a30' : ring.starved ? '#804040' : '#8a7a5a';
      ctx.stroke();
    }
  }

  // Units
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labels: { text: string; x: number; y: number; color: string }[] = [];
  for (const u of world.units) {
    if (!isAlive(u)) continue;
    const s = unitScreen(world, v, u);
    const size = Math.max(2.5, UNIT_STATS[u.kind].size * v.scale * 1.1);
    const wavering = u.morale < 30;
    ctx.globalAlpha = wavering ? 0.5 : 1;
    ctx.beginPath();
    ctx.arc(s.x, s.y, size, 0, Math.PI * 2);
    ctx.fillStyle = KIND_COLOR[u.kind];
    ctx.fill();
    if (u.stunned > 0) {
      ctx.strokeStyle = '#b080ff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (u.kind === 'maharathi' && u.commander) {
      const c = world.commanders.find((x) => x.id === u.commander)!;
      ctx.fillStyle = '#20180c';
      ctx.font = `bold ${Math.max(9, size)}px system-ui`;
      ctx.fillText(c.name[0]!, s.x, s.y + 0.5);
      labels.push({
        text: c.name + (c.mode !== 'post' ? ` (${c.mode})` : ''),
        x: s.x,
        y: s.y - size - 8,
        color: c.mode === 'post' ? '#f0d8a0' : '#ff7050',
      });
    }
    ctx.globalAlpha = 1;
    if (u.hp < u.maxHp) {
      const w = size * 2.2;
      ctx.fillStyle = '#3a1a14';
      ctx.fillRect(s.x - w / 2, s.y + size + 2, w, 2.5);
      ctx.fillStyle = '#d04030';
      ctx.fillRect(s.x - w / 2, s.y + size + 2, (w * Math.max(0, u.hp)) / u.maxHp, 2.5);
    }
    if (u.id === selectedId) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, size + 4, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.lineWidth = 1;

  // Commander names on top of everything else, outlined for readability
  ctx.font = '11px system-ui';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#17130e';
  for (const l of labels) {
    ctx.strokeText(l.text, l.x, l.y);
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, l.x, l.y);
  }
  ctx.lineWidth = 1;

  // Breach targets: numbered red crosshairs, in the order to shoot them
  const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 180);
  targets.forEach((id, i) => {
    const u = world.units[id];
    if (!u || !isAlive(u)) return;
    const s = unitScreen(world, v, u);
    const r = Math.max(9, UNIT_STATS[u.kind].size * v.scale * 1.1 + 6);
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = '#ff4a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.moveTo(s.x - r - 4, s.y); ctx.lineTo(s.x - r + 3, s.y);
    ctx.moveTo(s.x + r + 4, s.y); ctx.lineTo(s.x + r - 3, s.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.font = 'bold 11px system-ui';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#17130e';
    ctx.strokeText(String(i + 1), s.x + r + 2, s.y - r);
    ctx.fillStyle = '#ff7a6a';
    ctx.fillText(String(i + 1), s.x + r + 2, s.y - r);
  });
  ctx.lineWidth = 1;

  // Gap indicators at Arjuna's angle on the bounding rings
  for (const ri of bounds) {
    const ring = world.rings[ri]!;
    if (ring.isCore) continue;
    const open = isPassable(world, ri, p.theta);
    const s = toScreen(v, ring.radius, p.theta);
    ctx.beginPath();
    ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
    ctx.strokeStyle = open ? '#60f060' : 'rgba(255,90,70,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.lineWidth = 1;

  // Effects: arrows exchanged
  const ps = toScreen(v, p.r, p.theta);
  for (const e of effects) {
    const other = e.ev.type === 'playerHit' ? e.ev.from : e.ev.to;
    if (other === undefined || other < 0) continue;
    const u = world.units[other]!;
    const us = unitScreen(world, v, u);
    ctx.globalAlpha = Math.min(1, e.ttl / 6);
    ctx.strokeStyle = e.ev.type === 'playerHit' ? '#ff5040' : '#ffe070';
    ctx.beginPath();
    ctx.moveTo(us.x, us.y);
    ctx.lineTo(ps.x, ps.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Arjuna
  ctx.beginPath();
  ctx.arc(ps.x, ps.y, ARJUNA.range * v.scale, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,220,120,0.08)';
  ctx.stroke();
  ctx.save();
  ctx.translate(ps.x, ps.y);
  ctx.rotate(arjunaFacing(world)); // faces where he is going
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-10, 11);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -11);
  ctx.closePath();
  ctx.fillStyle = p.defending ? '#80c0ff' : '#ffd040';
  ctx.fill();
  ctx.strokeStyle = '#000';
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 11px system-ui';
  ctx.fillText('Arjuna', ps.x, ps.y + 24);
}

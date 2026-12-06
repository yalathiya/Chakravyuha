/**
 * Scripted player policies for headless analysis. They are NOT solutions: they're different play styles,
 * used to check that different decisions lead to different battles.
 */
import { angDiff, angDist } from '../src/sim/geometry';
import { next } from '../src/sim/rng';
import type { Action, Unit, WorldState } from '../src/sim/types';
import {
  boundingRings,
  distToPlayer,
  isAlive,
  isPassable,
  nearestSlot,
  playerCorridor,
  ringCount,
  slotAngle,
} from '../src/sim/world';
import { ARJUNA, crossTicks } from '../src/sim/config';
import { createRng, type Rng } from '../src/sim/rng';

export type Policy = (w: WorldState, mem: PolicyMemory) => Action[];
export interface PolicyMemory {
  rng: Rng;
  data: Record<string, number>;
}
export function newMemory(seed: number): PolicyMemory {
  return { rng: createRng(seed ^ 0x5bd1e995), data: {} };
}

function moveTo(w: WorldState, targetTheta: number, radial: -1 | 0 | 1): Action {
  const d = angDiff(w.player.theta, targetTheta);
  const angular = Math.abs(d) < 0.01 ? 0 : d > 0 ? 1 : -1;
  return { type: 'move', radial, angular };
}

function approachGate(w: WorldState): Action[] {
  const ring = w.rings[0]!;
  const target = slotAngle(ring, ring.gateSlots[Math.floor(ring.gateSlots.length / 2)]!);
  return [moveTo(w, target, angDist(w.player.theta, target) < 0.04 ? 1 : 0)];
}

/** The ring Arjuna is trying to break next: inward until the king falls, then outward. */
function nextRing(w: WorldState): number | null {
  const c = playerCorridor(w);
  if (!w.coreDefeated) return c < ringCount(w) ? c : null;
  return c > 0 ? c - 1 : null;
}

function dir(w: WorldState): -1 | 1 {
  return w.coreDefeated ? -1 : 1;
}

function blockerAt(w: WorldState, ringIdx: number, theta: number): Unit | undefined {
  const ring = w.rings[ringIdx]!;
  const id = ring.slots[nearestSlot(ring, theta)]!;
  return id >= 0 ? w.units[id] : undefined;
}

function shoot(w: WorldState, u: Unit | undefined): Action[] {
  if (!u || !isAlive(u) || distToPlayer(w, u) > ARJUNA.range) return [];
  if (w.player.cd.shoot > 0) return [];
  return [{ type: 'shoot', targetId: u.id }];
}

function coreTarget(w: WorldState): Unit | undefined {
  const core = w.rings[ringCount(w)]!;
  const dur = w.commanders.find((c) => c.id === 'duryodhana')!;
  const king = w.units[dur.unitId]!;
  if (isAlive(king)) return king;
  for (const id of core.slots) if (id >= 0) return w.units[id];
  return undefined;
}

/** Core logic shared by most styles: break the ring ahead at a chosen angle. */
function breach(w: WorldState, angle: number, extra: Action[] = []): Action[] {
  const ri = nextRing(w);
  if (ri === null) {
    // core chamber (inward) or outside (outward)
    if (!w.coreDefeated) {
      const t = coreTarget(w);
      return [moveTo(w, w.player.theta, 1), ...shoot(w, t), ...extra];
    }
    return [moveTo(w, w.player.theta, -1), ...extra];
  }
  const actions: Action[] = [moveTo(w, angle, dir(w))];
  if (!isPassable(w, ri, w.player.theta)) actions.push(...shoot(w, blockerAt(w, ri, w.player.theta)));
  return actions.concat(extra);
}

/** Opens a real breach (blocker + both neighbours) before driving through; reads refill timers; volleys clusters; rests when tired. */
function carefulBreach(w: WorldState, mem: PolicyMemory): Action[] {
  const p = w.player;
  const ri = nextRing(w);
  // While driving through a gap there is nothing to shoot: keep the shield up.
  if (p.crossing) return [{ type: 'defend', on: true }, ...breach(w, p.theta)];
  if (ri === null) return [{ type: 'defend', on: false }, ...breach(w, p.theta)];
  if (mem.data.resting === 1 && p.stamina > 70) mem.data.resting = 0;
  if (p.stamina < 12) mem.data.resting = 1;
  const ring = w.rings[ri]!;
  const k = nearestSlot(ring, p.theta);
  const n = ring.slotCount;
  const blockers = [k, (k + 1) % n, (k - 1 + n) % n]
    .map((s) => ring.slots[s]!)
    .filter((id) => id >= 0)
    .map((id) => w.units[id]!)
    .filter((u) => u.stunned <= 0);
  const actions: Action[] = [{ type: 'defend', on: mem.data.resting === 1 }];
  // Read the formation: is reinforcement about to fill this gap before the crossing completes?
  const refillSoon = !ring.starved && ring.reserves > 0 && ring.refill[k]! >= 0 && ring.refill[k]! <= crossTicks(w.config);
  if (blockers.length === 0 && isPassable(w, ri, p.theta) && !refillSoon) return actions.concat([moveTo(w, p.theta, dir(w))]);
  // Nothing to shoot yet (waiting for a refill to arrive): defend instead of standing exposed.
  if (blockers.length === 0) actions[0] = { type: 'defend', on: true };
  // Close up to the ring edge first (the move is blocked at the edge anyway), then wait and shoot.
  const edgeR = ring.radius + (dir(w) === 1 ? ARJUNA.edgeMargin : -ARJUNA.edgeMargin);
  actions.push(moveTo(w, p.theta, Math.abs(p.r - edgeR) > 2 ? dir(w) : 0));
  if (mem.data.resting === 1) return actions;
  if (blockers.length >= 2 && p.cd.volley === 0 && p.stamina > 30) actions.push({ type: 'volley' });
  else actions.push(...shoot(w, blockers.sort((a, b) => a.hp - b.hp)[0]));
  return actions;
}

export const policies: Record<string, Policy> = {
  /** Punch straight ahead wherever Arjuna stands. */
  aggressive(w) {
    if (!w.player.entered) return approachGate(w);
    const extra: Action[] = [];
    if (w.player.cd.volley === 0 && w.player.arrows > 50 && w.player.stamina > 40) extra.push({ type: 'volley' });
    return breach(w, w.player.theta, extra);
  },

  /** Look for the weakest sector of the next ring and break there. */
  flanker(w, mem) {
    if (!w.player.entered) return approachGate(w);
    const ri = nextRing(w);
    if (ri === null) return breach(w, w.player.theta);
    if ((mem.data.retarget ?? 0) <= w.tick) {
      const ring = w.rings[ri]!;
      let best = w.player.theta;
      let bestScore = Infinity;
      for (let k = 0; k < ring.slotCount; k++) {
        let score = 0;
        for (let d = -2; d <= 2; d++) {
          const id = ring.slots[(k + d + ring.slotCount) % ring.slotCount]!;
          if (id >= 0) score += w.units[id]!.hp * (w.units[id]!.kind === 'maharathi' ? 3 : 1);
        }
        score += angDist(slotAngle(ring, k), w.player.theta) * 60; // travel cost
        if (score < bestScore) {
          bestScore = score;
          best = slotAngle(ring, k);
        }
      }
      mem.data.target = best;
      mem.data.retarget = w.tick + 40;
    }
    return breach(w, mem.data.target ?? w.player.theta);
  },

  /** Uses astras as soon as they help. */
  astraHeavy(w) {
    if (!w.player.entered) return approachGate(w);
    const p = w.player;
    const extra: Action[] = [];
    const ri = nextRing(w);
    if (ri !== null && p.astras.agneya > 0) extra.push({ type: 'astra', astra: 'agneya', ring: ri });
    else if (ri !== null && p.astras.vayavya > 0 && isPassable(w, ri, p.theta)) extra.push({ type: 'astra', astra: 'vayavya' });
    else if (p.astras.sammohana > 0 && p.hp < w.config.arjunaHp * 0.5) extra.push({ type: 'astra', astra: 'sammohana' });
    return breach(w, p.theta, extra);
  },

  /** Defends while hurt, attacks commanders' charioteers, presses when healthy. */
  patient(w, mem) {
    if (!w.player.entered) return approachGate(w);
    const p = w.player;
    const resting = mem.data.resting === 1;
    if (!resting && p.stamina < 15) mem.data.resting = 1;
    if (resting && p.stamina > 80) mem.data.resting = 0;
    if (mem.data.resting === 1) return [{ type: 'defend', on: true }, moveTo(w, p.theta, 0)];
    const actions: Action[] = [{ type: 'defend', on: false }];
    for (const ri of boundingRings(w)) {
      for (const id of w.rings[ri]!.slots) {
        if (id < 0) continue;
        const u = w.units[id]!;
        if (u.kind !== 'maharathi' || !u.commander) continue;
        const c = w.commanders.find((x) => x.id === u.commander)!;
        if (distToPlayer(w, u) > ARJUNA.range || p.cd.disable > 0) continue;
        if (c.parts.charioteer > 0) return actions.concat([{ type: 'disable', targetId: u.id, part: 'charioteer' }, moveTo(w, p.theta, 0)]);
      }
    }
    return actions.concat(breach(w, p.theta));
  },

  /** Feints: hammers one sector, then switches to break elsewhere (tests Drona's flaw). */
  feinter(w, mem) {
    if (!w.player.entered) return approachGate(w);
    const ri = nextRing(w);
    if (ri === null) return breach(w, w.player.theta);
    if (w.player.crossing) return carefulBreach(w, mem);
    if (mem.data.ring !== ri) {
      mem.data.ring = ri;
      mem.data.phaseEnd = w.tick + 60;
      mem.data.feint = 1;
      mem.data.home = w.player.theta;
    }
    if (mem.data.feint === 1 && w.tick < mem.data.phaseEnd!) {
      const u = blockerAt(w, ri, w.player.theta);
      return [moveTo(w, mem.data.home!, 0), ...shoot(w, u)];
    }
    mem.data.feint = 0;
    const real = mem.data.home! + Math.PI / 2;
    if (angDist(w.player.theta, real) > 0.03 && !w.player.crossing) return [moveTo(w, real, 0)];
    return carefulBreach(w, mem);
  },

  /** Opens a real breach (blocker + both neighbours) before driving through; volleys clusters; rests when tired. */
  breacher(w, mem) {
    if (!w.player.entered) return approachGate(w);
    return carefulBreach(w, mem);
  },

  /** Random decisions every second. A baseline for "no plan". */
  random(w, mem) {
    if ((mem.data.until ?? 0) > w.tick) return [];
    mem.data.until = w.tick + 10;
    const r = next(mem.rng);
    const radial = (Math.floor(next(mem.rng) * 3) - 1) as -1 | 0 | 1;
    const angular = (Math.floor(next(mem.rng) * 3) - 1) as -1 | 0 | 1;
    const actions: Action[] = [{ type: 'move', radial: next(mem.rng) < 0.6 ? 1 : radial, angular }];
    const bounds = boundingRings(w);
    if (r < 0.7 && bounds.length) {
      const ring = w.rings[bounds[Math.floor(next(mem.rng) * bounds.length)]!]!;
      actions.push(...shoot(w, blockerAt(w, ring.index, w.player.theta)));
    } else if (r < 0.75) actions.push({ type: 'volley' });
    else if (r < 0.78) actions.push({ type: 'astra', astra: (['agneya', 'vayavya', 'sammohana'] as const)[Math.floor(next(mem.rng) * 3)]! });
    return actions;
  },
};

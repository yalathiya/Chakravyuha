/**
 * Player assist: reads the formation the way an experienced player would, for hints, target markers,
 * auto-aim and the tutorial. Read-only: it never changes the sim.
 */
import { ARJUNA, crossTicks } from '../sim/config';
import type { Unit, WorldState } from '../sim/types';
import { distToPlayer, isAlive, isPassable, isTargetable, nearestSlot, playerCorridor } from '../sim/world';

export type BreachStatus = 'closed' | 'guarded' | 'trap' | 'open';

export interface BreachInfo {
  /** The ring Arjuna has to break next. */
  ring: number;
  outward: boolean;
  key: 'W' | 'S';
  status: BreachStatus;
  /** Unit ids to shoot, in order: the blocker first, then neighbours who would close the gap. */
  targets: number[];
}

/** A neighbour that would step into the gap (close ranks) while Arjuna crosses. */
function canCloseGap(u: Unit): boolean {
  return u.state === 'holding' && u.stunned <= 0 && u.morale >= 30 && u.kind !== 'maharathi';
}

export function breachInfo(world: WorldState): BreachInfo | null {
  const p = world.player;
  const c = playerCorridor(world);
  const outward = world.coreDefeated;
  const ri = outward ? c - 1 : c;
  const ring = world.rings[ri];
  if (!ring || ring.isCore) return null;
  const k = nearestSlot(ring, p.theta);
  const n = ring.slotCount;
  const blockerId = ring.slots[k]!;
  const blocker = blockerId >= 0 ? world.units[blockerId]! : undefined;
  const isGate = ring.gateOpen && ring.gateSlots.includes(k);
  const guards = isGate
    ? []
    : [(k + 1) % n, (k - 1 + n) % n]
        .map((s) => ring.slots[s]!)
        .filter((id) => id >= 0 && canCloseGap(world.units[id]!))
        .map((id) => world.units[id]!)
        .sort((a, b) => a.hp - b.hp);

  const passable = isPassable(world, ri, p.theta);
  const refillSoon =
    !isGate && !ring.starved && ring.reserves > 0 && ring.refill[k]! >= 0 && ring.refill[k]! <= crossTicks(world.config);
  const status: BreachStatus = !passable ? 'closed' : refillSoon ? 'trap' : guards.length > 0 ? 'guarded' : 'open';

  const targets: number[] = [];
  if (!p.entered) return { ring: ri, outward, key: 'W', status, targets }; // outside: the gate is the way in
  if (blocker && isAlive(blocker) && blocker.state === 'holding') targets.push(blocker.id);
  for (const g of guards) targets.push(g.id);
  return { ring: ri, outward, key: outward ? 'S' : 'W', status, targets };
}

/** Duryodhana, if Arjuna is in the core chamber and can hit him. */
export function kingIfInRange(world: WorldState): Unit | undefined {
  const d = world.commanders.find((c) => c.id === 'duryodhana');
  if (!d) return undefined;
  const u = world.units[d.unitId]!;
  return isTargetable(world, u) && distToPlayer(world, u) <= ARJUNA.range ? u : undefined;
}

/** Best target for "Space with nothing selected": breach targets first (when assists are on), else the nearest enemy. */
export function autoTarget(world: WorldState, assist = true): Unit | undefined {
  // In the core chamber the king comes first.
  const king = assist ? kingIfInRange(world) : undefined;
  if (king) return king;
  const b = assist ? breachInfo(world) : null;
  if (b) {
    for (const id of b.targets) {
      const u = world.units[id]!;
      if (isTargetable(world, u) && distToPlayer(world, u) <= ARJUNA.range) return u;
    }
  }
  let best: Unit | undefined;
  let bestD = ARJUNA.range;
  for (const u of world.units) {
    if (!isTargetable(world, u)) continue;
    const d = distToPlayer(world, u);
    if (d <= bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

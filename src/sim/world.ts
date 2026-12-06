/** Shared world helpers: positions, corridors, slot lookups, unit creation. */
import { ARJUNA, COMMANDER_NAMES, COMMANDER_PARTS, MORALE, UNIT_STATS, type ChakraConfig } from './config';
import { TAU, angDiff, norm, polarDist } from './geometry';
import type { CommanderId, Ring, Unit, UnitKind, WorldState } from './types';

export function slotAngle(ring: Ring, slot: number): number {
  return ring.offset + (slot * TAU) / ring.slotCount;
}

export function nearestSlot(ring: Ring, theta: number): number {
  const step = TAU / ring.slotCount;
  return Math.round(norm(theta - ring.offset) / step) % ring.slotCount;
}

export function isAlive(u: Unit): boolean {
  return u.state === 'holding' || u.state === 'shifting';
}

/** World angle of a unit, interpolated while shifting between slots. */
export function unitAngle(world: WorldState, u: Unit): number {
  const ring = world.rings[u.ring]!;
  const to = slotAngle(ring, u.slot);
  if (u.state !== 'shifting' || u.shiftLeft <= 0) return to;
  const from = slotAngle(ring, u.fromSlot);
  const p = 1 - u.shiftLeft / world.config.shiftDuration;
  return from + angDiff(from, to) * p;
}

export function unitRadius(world: WorldState, u: Unit): number {
  return world.rings[u.ring]!.radius;
}

export function distToPlayer(world: WorldState, u: Unit): number {
  const p = world.player;
  return polarDist(p.r, p.theta, unitRadius(world, u), unitAngle(world, u));
}

/** Non-core ring count. */
export function ringCount(world: WorldState): number {
  return world.rings.length - 1;
}

/**
 * Corridor index for a radius: number of non-core rings whose radius is greater.
 * 0 = outside the formation, ringCount = the core chamber.
 */
export function corridorOf(world: WorldState, r: number): number {
  let c = 0;
  for (let i = 0; i < ringCount(world); i++) if (world.rings[i]!.radius > r) c++;
  return c;
}

/** While crossing, Arjuna still counts as in the corridor he started from, until the crossing completes. */
export function playerCorridor(world: WorldState): number {
  const p = world.player;
  return corridorOf(world, p.crossing ? p.crossing.startR : p.r);
}

/** Rings that bound the corridor (only these can exchange fire with Arjuna). */
export function boundingRings(world: WorldState, corridor = playerCorridor(world)): number[] {
  const out: number[] = [];
  if (corridor - 1 >= 0) out.push(corridor - 1);
  if (corridor < world.rings.length) out.push(corridor);
  return out;
}

export function isTargetable(world: WorldState, u: Unit): boolean {
  return isAlive(u) && boundingRings(world).includes(u.ring);
}

/** A ring can be crossed where the slot nearest the angle is empty or its unit is still in transit. */
export function isPassable(world: WorldState, ringIdx: number, theta: number): boolean {
  const ring = world.rings[ringIdx]!;
  if (ring.isCore) return false;
  const id = ring.slots[nearestSlot(ring, theta)]!;
  if (id < 0) return true;
  return world.units[id]!.state === 'shifting';
}

export function heatBin(theta: number, bins: number): number {
  return Math.floor(norm(theta) / (TAU / bins)) % bins;
}

export function makeUnit(
  world: WorldState,
  kind: UnitKind,
  ringIdx: number,
  slot: number,
  commander: CommanderId | null = null,
): Unit {
  const s = UNIT_STATS[kind];
  const u: Unit = {
    id: world.units.length,
    kind,
    ring: ringIdx,
    slot,
    fromSlot: slot,
    shiftLeft: 0,
    hp: s.hp,
    maxHp: s.hp,
    atk: s.atk,
    range: s.range,
    interval: s.interval,
    cooldown: s.interval,
    morale: MORALE.start,
    state: 'holding',
    stunned: 0,
    rampaging: false,
    commander,
  };
  world.units.push(u);
  world.rings[ringIdx]!.slots[slot] = u.id;
  return u;
}

export function addCommander(world: WorldState, id: CommanderId, ringIdx: number, slot: number): void {
  const ring = world.rings[ringIdx]!;
  const existing = ring.slots[slot]!;
  if (existing >= 0) world.units[existing]!.state = 'dead'; // replace placeholder troop
  const u = makeUnit(world, 'maharathi', ringIdx, slot, id);
  world.commanders.push({
    id,
    name: COMMANDER_NAMES[id],
    unitId: u.id,
    ring: ringIdx,
    postSlot: slot,
    mode: 'post',
    parts: {
      charioteer: COMMANDER_PARTS.charioteer.hp,
      bow: COMMANDER_PARTS.bow.hp,
      wheel: COMMANDER_PARTS.wheel.hp,
    },
    bowDisabledTicks: 0,
    moveTimer: 0,
    decisionTimer: world.commanders.length * 3, // stagger
    memo: {},
  });
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function newPlayer(config: ChakraConfig, theta: number) {
  return {
    r: config.outerRadius + 45,
    theta,
    hp: config.arjunaHp,
    stamina: ARJUNA.stamina,
    arrows: ARJUNA.arrows,
    chariot: ARJUNA.chariot,
    astras: { agneya: 1, vayavya: 1, sammohana: 1 },
    intentRadial: 0 as const,
    intentAngular: 0 as const,
    defending: false,
    cd: { shoot: 0, volley: 0, charge: 0, disable: 0 },
    entered: false,
    exited: false,
    deepest: 0,
    kills: 0,
    lastTheta: theta,
    crossing: null as null | { ring: number; inward: boolean; progress: number; startR: number },
  };
}

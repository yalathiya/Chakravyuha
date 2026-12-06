/**
 * Chakra (wheel) vyuha: formation-level rules.
 * Geometry, rotation, gate, sealing, close-ranks, refill from reserves, reserve transfers.
 */
import { COMMANDER_AI, COMMANDER_ORDER, DEFAULT_CHAKRA, MIX_INNER, MIX_OUTER, type ChakraConfig } from '../config';
import { TAU, angDist } from '../geometry';
import { createRng, int, weighted } from '../rng';
import type { CommanderId, Ring, SimEvent, Unit, UnitKind, WorldState } from '../types';
import {
  addCommander,
  boundingRings,
  heatBin,
  isAlive,
  lerp,
  makeUnit,
  newPlayer,
  slotAngle,
} from '../world';

type TroopKind = Exclude<UnitKind, 'maharathi'>;

function mixAt(t: number): Record<TroopKind, number> {
  return {
    foot: lerp(MIX_OUTER.foot, MIX_INNER.foot, t),
    archer: lerp(MIX_OUTER.archer, MIX_INNER.archer, t),
    elephant: lerp(MIX_OUTER.elephant, MIX_INNER.elephant, t),
    ratha: lerp(MIX_OUTER.ratha, MIX_INNER.ratha, t),
  };
}

/** Which commander guards which ring, adapted to the ring count. */
export function commanderLayout(rings: number): (CommanderId | null)[] {
  const out: (CommanderId | null)[] = new Array(rings).fill(null);
  if (rings >= COMMANDER_ORDER.length) {
    COMMANDER_ORDER.forEach((id, i) => (out[i] = id));
    return out;
  }
  out[0] = 'jayadratha';
  if (rings >= 2) out[rings - 1] = 'drona';
  const middle: CommanderId[] = ['shalya', 'kripa', 'karna', 'ashwatthama'];
  for (let i = 1; i < rings - 1; i++) out[i] = middle[i - 1] ?? null;
  return out;
}

export function createChakraWorld(seed: number, overrides: Partial<ChakraConfig> = {}): WorldState {
  const config: ChakraConfig = { ...DEFAULT_CHAKRA, ...overrides };
  config.rings = Math.max(3, Math.min(7, Math.round(config.rings)));
  const rng = createRng(seed);
  const R = config.rings;

  const world: WorldState = {
    tick: 0,
    seed,
    rng,
    config,
    rings: [],
    units: [],
    commanders: [],
    player: newPlayer(config, 0),
    intel: { heat: new Array(16).fill(0), astrasUsed: 0, kills: 0, commandersKilled: 0, corridorEnteredAt: 0, crossings: [] },
    transfers: [],
    initialUnits: 0,
    coreDefeated: false,
    outcome: null,
  };

  for (let i = 0; i <= R; i++) {
    const isCore = i === R;
    const t = R === 1 ? 0 : Math.min(1, i / (R - 1));
    const spacing0 = R > 1 ? (config.outerRadius - config.innerRadius) / (R - 1) : 0;
    const radius = isCore ? config.coreRadius : config.outerRadius - i * spacing0;
    const spacing = lerp(config.slotSpacingOuter, config.slotSpacingInner, t);
    const slotCount = isCore ? 3 : Math.max(6, Math.round((TAU * radius) / spacing));
    const speed = lerp(config.rotSpeedOuter, config.rotSpeedInner, t);
    const dir = i % 2 === 0 ? 1 : -1;
    const ring: Ring = {
      index: i,
      isCore,
      radius,
      slotCount,
      slots: new Array(slotCount).fill(-1),
      refill: new Array(slotCount).fill(-1),
      offset: int(rng, 0, 1000) / 1000 * TAU,
      baseAngVel: isCore ? 0 : (dir * speed) / radius,
      angVel: isCore ? 0 : (dir * speed) / radius,
      angVelMult: 1,
      angVelMultTicks: 0,
      frozen: 0,
      reserves: isCore ? 0 : Math.round(slotCount * lerp(config.reserveFracOuter, config.reserveFracInner, t)),
      mix: mixAt(t),
      sealed: false,
      gateSlots: [],
      gateOpen: false,
      tightened: 0,
      focusFire: 0,
      shiftTimer: config.shiftInterval,
      starved: false,
      priorityAngle: 0,
      priorityTicks: 0,
    };
    world.rings.push(ring);
    if (!isCore) {
      for (let k = 0; k < slotCount; k++) makeUnit(world, weighted(rng, ring.mix), i, k);
    }
  }

  // Core chamber: Duryodhana with two elite rathas.
  addCommander(world, 'duryodhana', R, 0);
  makeUnit(world, 'ratha', R, 1);
  makeUnit(world, 'ratha', R, 2);

  // The open gate in the outer ring, with Jayadratha beside it.
  const outer = world.rings[0]!;
  const gateCenter = int(rng, 0, outer.slotCount);
  const half = Math.floor(config.gateWidth / 2);
  for (let d = -half; d < config.gateWidth - half; d++) {
    const k = (gateCenter + d + outer.slotCount) % outer.slotCount;
    const id = outer.slots[k]!;
    if (id >= 0) world.units[id]!.state = 'dead';
    outer.slots[k] = -1;
    outer.gateSlots.push(k);
  }
  outer.gateOpen = true;

  const layout = commanderLayout(R);
  layout.forEach((cid, ringIdx) => {
    if (!cid) return;
    const ring = world.rings[ringIdx]!;
    const slot =
      cid === 'jayadratha'
        ? (gateCenter + config.gateWidth - half) % ring.slotCount
        : int(rng, 0, ring.slotCount);
    addCommander(world, cid, ringIdx, slot);
  });

  // Placeholder troops replaced at setup are not real units: drop them from the count.
  world.initialUnits =
    world.units.filter((u) => isAlive(u) && !world.rings[u.ring]!.isCore).length +
    world.rings.reduce((s, r) => s + r.reserves, 0);
  world.player = newPlayer(config, slotAngle(outer, gateCenter) + config.startAngleOffset);
  return world;
}

/** Rotate every ring, easing its speed toward the target set by orders, freezes and stalls. */
export function rotateRings(world: WorldState): void {
  for (const ring of world.rings) {
    if (ring.isCore) continue;
    let target = ring.baseAngVel * (ring.angVelMultTicks > 0 ? ring.angVelMult : 1);
    if (ring.frozen > 0) target = 0;
    ring.angVel += (target - ring.angVel) * COMMANDER_AI.rotRamp;
    if (ring.frozen > 0) ring.angVel = 0;
    ring.offset += ring.angVel;
    if (ring.angVelMultTicks > 0) ring.angVelMultTicks--;
    if (ring.frozen > 0) ring.frozen--;
    if (ring.tightened > 0) ring.tightened--;
    if (ring.focusFire > 0) ring.focusFire--;
    if (ring.priorityTicks > 0) ring.priorityTicks--;
  }
}

export function updateShifts(world: WorldState): void {
  for (const u of world.units) {
    if (u.state !== 'shifting') continue;
    u.shiftLeft--;
    if (u.shiftLeft <= 0) {
      u.state = 'holding';
      u.fromSlot = u.slot;
    }
  }
}

function canShift(u: Unit): boolean {
  return u.state === 'holding' && u.stunned <= 0 && u.morale >= 30 && u.kind !== 'maharathi' && !u.rampaging;
}

/**
 * Close ranks: on the rings bounding Arjuna's corridor, the gap nearest him is filled by the neighbour
 * on the far side, which pushes the gap away from him. Sealed or tightened rings do it faster.
 */
export function closeRanks(world: WorldState): void {
  const p = world.player;
  const cfg = world.config;
  for (const ri of boundingRings(world)) {
    const ring = world.rings[ri]!;
    if (ring.isCore) continue;
    ring.shiftTimer--;
    if (ring.shiftTimer > 0) continue;
    let interval = cfg.shiftInterval;
    if (ring.sealed) interval *= COMMANDER_AI.sealShiftMult;
    if (ring.tightened > 0) interval *= COMMANDER_AI.tightenMult;
    ring.shiftTimer = Math.max(2, Math.round(interval));

    let best = -1;
    let bestDist = cfg.threatWindow;
    for (let k = 0; k < ring.slotCount; k++) {
      if (ring.slots[k]! >= 0) continue;
      if (ring.gateOpen && ring.gateSlots.includes(k)) continue;
      const d = angDist(slotAngle(ring, k), p.theta);
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    if (best < 0) continue;

    const n = ring.slotCount;
    const left = (best - 1 + n) % n;
    const right = (best + 1) % n;
    const dl = angDist(slotAngle(ring, left), p.theta);
    const dr = angDist(slotAngle(ring, right), p.theta);
    const order = dl >= dr ? [left, right] : [right, left];
    for (const nb of order) {
      const id = ring.slots[nb]!;
      if (id < 0) continue;
      const u = world.units[id]!;
      if (!canShift(u)) continue;
      ring.slots[nb] = -1;
      ring.slots[best] = u.id;
      ring.refill[best] = -1;
      u.fromSlot = nb;
      u.slot = best;
      u.shiftLeft = cfg.shiftDuration;
      u.state = 'shifting';
      break;
    }
  }
}

function refillDelay(world: WorldState, ring: Ring, slot: number): number {
  let d = world.config.refillDelay;
  if (ring.sealed) d *= COMMANDER_AI.sealRefillMult;
  // Commander orders don't stack: the strongest one applies.
  let order = 1;
  if (ring.tightened > 0) order = Math.min(order, COMMANDER_AI.tightenMult);
  if (ring.priorityTicks > 0 && angDist(slotAngle(ring, slot), ring.priorityAngle) < 0.6) {
    order = Math.min(order, COMMANDER_AI.priorityRefillMult);
  }
  return Math.max(5, Math.round(d * order));
}

/** Empty slots refill from the ring's reserves after a delay. */
export function refillRings(world: WorldState): void {
  for (const ring of world.rings) {
    if (ring.isCore) continue;
    for (let k = 0; k < ring.slotCount; k++) {
      if (ring.slots[k]! >= 0) {
        ring.refill[k] = -1;
        continue;
      }
      if (ring.gateOpen && ring.gateSlots.includes(k)) continue;
      if (ring.starved) continue;
      if (ring.refill[k]! < 0) {
        ring.refill[k] = refillDelay(world, ring, k);
        continue;
      }
      ring.refill[k] = ring.refill[k]! - 1;
      if (ring.refill[k]! > 0) continue;
      if (ring.reserves > 0) {
        ring.reserves--;
        makeUnit(world, weighted(world.rng, ring.mix), ring.index, k);
        ring.refill[k] = -1;
      } else {
        ring.refill[k] = refillDelay(world, ring, k);
      }
    }
  }
}

export function processTransfers(world: WorldState, events: SimEvent[]): void {
  const keep = [];
  for (const t of world.transfers) {
    if (t.arriveTick <= world.tick) {
      world.rings[t.to]!.reserves += t.count;
      events.push({ tick: world.tick, type: 'info', text: `${t.count} reserves reach ring ${t.to + 1}` });
    } else keep.push(t);
  }
  world.transfers = keep;
}

/** Called when Arjuna crosses a ring line. */
export function onCrossed(world: WorldState, ringIdx: number, inward: boolean, events: SimEvent[]): void {
  const ring = world.rings[ringIdx]!;
  world.intel.crossings.push({ tick: world.tick, ring: ringIdx, inward, bin: heatBin(world.player.theta, 8) });
  world.intel.corridorEnteredAt = world.tick;
  events.push({
    tick: world.tick,
    type: 'cross',
    text: `Arjuna breaks ${inward ? 'through' : 'out of'} ring ${ringIdx + 1}`,
  });
  if (!inward) return;
  if (ringIdx === 0 && ring.gateOpen) {
    ring.gateOpen = false;
    world.player.entered = true;
    ring.reserves += ring.gateSlots.length;
    for (const k of ring.gateSlots) ring.refill[k] = 5;
    const jay = world.commanders.find((c) => c.id === 'jayadratha' && isAlive(world.units[c.unitId]!));
    events.push({
      tick: world.tick,
      type: 'seal',
      text: jay
        ? 'Jayadratha seals the gate behind Arjuna. By his boon, no ally may follow.'
        : 'The gate closes behind Arjuna.',
    });
  }
  if (ringIdx === 0) world.player.entered = true;
  if (!ring.sealed) {
    ring.sealed = true;
    events.push({ tick: world.tick, type: 'seal', text: `Ring ${ringIdx + 1} seals behind Arjuna` });
  }
  world.player.deepest = Math.max(world.player.deepest, ringIdx + 1);
}

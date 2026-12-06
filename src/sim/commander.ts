/**
 * Commander AI: maharathis observe Arjuna and adapt. Each has a personality and an exploitable flaw.
 * Orders act through formation levers (tighten, rotation, focus fire, reserves, priority refill) or by
 * the commander moving along his ring to duel.
 */
import { COMMANDER_AI } from './config';
import { TAU, angDiff, angDist } from './geometry';
import type { Commander, Ring, SimEvent, WorldState } from './types';
import {
  heatBin,
  isAlive,
  nearestSlot,
  playerCorridor,
  ringCount,
  slotAngle,
  unitAngle,
} from './world';

function say(world: WorldState, events: SimEvent[], text: string): void {
  events.push({ tick: world.tick, type: 'order', text });
}

/** How many rings separate a ring from Arjuna's corridor (0 = it bounds his corridor). */
function ringDistance(world: WorldState, ringIdx: number): number {
  const c = playerCorridor(world);
  return Math.min(Math.abs(ringIdx - (c - 1)), Math.abs(ringIdx - c));
}

function canMove(c: Commander): boolean {
  return c.parts.charioteer > 0 && c.parts.wheel > 0;
}

/** Move a commander one slot along his ring toward a target slot (swapping with the troop there). */
function stepToward(world: WorldState, c: Commander, target: number): void {
  const u = world.units[c.unitId]!;
  const ring = world.rings[u.ring]!;
  const n = ring.slotCount;
  if (u.slot === target) return;
  const fwd = (target - u.slot + n) % n;
  const dir = fwd <= n / 2 ? 1 : -1;
  const ns = (u.slot + dir + n) % n;
  const other = ring.slots[ns]!;
  if (other >= 0) {
    const o = world.units[other]!;
    if (o.state === 'shifting') return;
    o.slot = u.slot;
    o.fromSlot = u.slot;
    ring.slots[u.slot] = o.id;
  } else {
    ring.slots[u.slot] = -1;
  }
  u.slot = ns;
  u.fromSlot = ns;
  ring.slots[ns] = u.id;
}

/** Send reserves from deeper rings to a target ring (they arrive after a delay). */
function reinforce(world: WorldState, to: number, count: number): number {
  let sent = 0;
  for (let from = ringCount(world) - 1; from > to && sent < count; from--) {
    const r = world.rings[from]!;
    const give = Math.min(r.reserves - 1, count - sent);
    if (give <= 0) continue;
    r.reserves -= give;
    sent += give;
    world.transfers.push({ from, to, count: give, arriveTick: world.tick + COMMANDER_AI.transferDelay });
  }
  return sent;
}

/** Nearest empty slot on a ring to Arjuna's angle, and whether it is drifting toward him. */
function gapNearPlayer(world: WorldState, ring: Ring): { dist: number; approaching: boolean } | null {
  const th = world.player.theta;
  let best: { dist: number; approaching: boolean } | null = null;
  for (let k = 0; k < ring.slotCount; k++) {
    if (ring.slots[k]! >= 0) continue;
    if (ring.gateOpen && ring.gateSlots.includes(k)) continue;
    const a = slotAngle(ring, k);
    const d = angDist(a, th);
    if (!best || d < best.dist) {
      const diff = angDiff(a, th); // >0: player is counter-clockwise of the gap
      best = { dist: d, approaching: Math.sign(diff) === Math.sign(ring.angVel) };
    }
  }
  return best;
}

type Brain = (world: WorldState, c: Commander, events: SimEvent[]) => void;

const brains: Record<Commander['id'], Brain> = {
  jayadratha(world, c, events) {
    const ring = world.rings[c.ring]!;
    if (!ring.gateOpen && ringDistance(world, c.ring) === 0 && ring.tightened <= 0) {
      ring.tightened = COMMANDER_AI.tightenDuration;
      say(world, events, 'Jayadratha holds the outer ring firm');
    }
  },

  shalya(world, c, events) {
    const ring = world.rings[c.ring]!;
    if (c.memo.boosted && ring.angVelMultTicks <= 0) {
      // Flaw: the horses tire after a burst; the ring stalls.
      c.memo.boosted = 0;
      ring.angVelMult = 0;
      ring.angVelMultTicks = COMMANDER_AI.shalyaStallDuration;
      c.memo.next = world.tick + COMMANDER_AI.shalyaStallDuration + 40;
      say(world, events, "Shalya's horses tire: ring " + (c.ring + 1) + ' slows to a halt');
      return;
    }
    if ((c.memo.next ?? 0) > world.tick || ringDistance(world, c.ring) !== 0) return;
    const gap = gapNearPlayer(world, ring);
    if (!gap || gap.dist > 0.6) return;
    ring.angVelMult = gap.approaching ? -COMMANDER_AI.shalyaBoostMult * 0.7 : COMMANDER_AI.shalyaBoostMult;
    ring.angVelMultTicks = COMMANDER_AI.shalyaBoostDuration;
    c.memo.boosted = 1;
    say(world, events, `Shalya ${gap.approaching ? 'reverses' : 'whips'} ring ${c.ring + 1} to carry the gap away`);
  },

  kripa(world, c, events) {
    const ring = world.rings[c.ring]!;
    if (ringDistance(world, c.ring) <= 1 && ring.tightened <= 0) {
      ring.tightened = COMMANDER_AI.tightenDuration;
      say(world, events, `Kripa steadies ring ${c.ring + 1}`);
    }
  },

  karna(world, c, events) {
    const near = ringDistance(world, c.ring) === 0;
    if (c.mode === 'post') {
      const u = world.units[c.unitId]!;
      const sectorHeat = world.intel.heat[heatBin(unitAngle(world, u), world.intel.heat.length)]!;
      const provoked = world.intel.commandersKilled > (c.memo.seenKills ?? 0) || sectorHeat > 150;
      if (near && (provoked || world.player.kills >= 8)) {
        c.mode = 'duel';
        c.memo.lastNear = world.tick;
        say(world, events, 'Karna leaves his post to challenge Arjuna!');
      }
      c.memo.seenKills = world.intel.commandersKilled;
      return;
    }
    if (near) c.memo.lastNear = world.tick;
    else if (world.tick - (c.memo.lastNear ?? 0) > 120) {
      c.mode = 'post';
      say(world, events, 'Karna returns to his post');
    }
  },

  ashwatthama(world, c, events) {
    if (c.memo.anger && c.mode !== 'rampage') {
      c.mode = 'rampage';
      c.memo.rageUntil = world.tick + 300;
      world.rings[c.ring]!.starved = true;
      say(world, events, `Ashwatthama rages after Arjuna and abandons the command of ring ${c.ring + 1}!`);
      return;
    }
    if (c.mode === 'rampage') {
      if (world.tick > (c.memo.rageUntil ?? 0)) {
        c.mode = 'post';
        c.memo.anger = 0;
        world.rings[c.ring]!.starved = false;
        say(world, events, 'Ashwatthama returns to his ring');
      }
      return;
    }
    if (ringDistance(world, c.ring) <= 1 && (c.memo.next ?? 0) <= world.tick) {
      const c0 = playerCorridor(world);
      for (const ri of [c0 - 1, c0]) {
        const r = world.rings[ri];
        if (r && !r.isCore) r.focusFire = COMMANDER_AI.focusFireDuration;
      }
      c.memo.next = world.tick + COMMANDER_AI.focusFireDuration + 60;
      say(world, events, 'Ashwatthama orders the archers to focus on Arjuna');
    }
  },

  drona(world, c, events) {
    if (!world.player.entered || (c.memo.next ?? 0) > world.tick) return;
    const c0 = playerCorridor(world);
    const target = c0; // the ring Arjuna must break next
    const ring = world.rings[target];
    if (!ring || ring.isCore) return;

    // Flaw: Drona trusts the pattern of the battle so far (heat history) over the present moment.
    const heat = world.intel.heat;
    const total = heat.reduce((s, h) => s + h, 0);
    let maxBin = 0;
    for (let i = 1; i < heat.length; i++) if (heat[i]! > heat[maxBin]!) maxBin = i;
    const binWidth = TAU / heat.length;
    const patterned = total > 0 && heat[maxBin]! / total > 0.35;
    const predicted = patterned
      ? (maxBin + 0.5) * binWidth
      : world.player.theta + (world.player.theta - world.player.lastTheta) * 30;

    ring.priorityAngle = predicted;
    ring.priorityTicks = 120;
    ring.tightened = Math.max(ring.tightened, COMMANDER_AI.tightenDuration);
    const sent = reinforce(world, target, 3);
    c.memo.next = world.tick + 80;
    say(
      world,
      events,
      `Drona ${patterned ? 'reads your pattern and' : 'anticipates your path and'} fortifies ring ${target + 1}` +
        (sent ? ` (+${sent} reserves)` : ''),
    );
  },

  duryodhana(world, c, events) {
    if (c.memo.panicked) return;
    let alive = 0;
    for (const u of world.units) if (isAlive(u) && !world.rings[u.ring]!.isCore) alive++;
    const reserves = world.rings.reduce((s, r) => s + r.reserves, 0);
    const lossFrac = 1 - (alive + reserves) / world.initialUnits;
    const R = ringCount(world);
    const threatened = world.player.entered && R - playerCorridor(world) <= COMMANDER_AI.duryodhanaPanicDepth;
    if (lossFrac < COMMANDER_AI.duryodhanaPanicLossFrac && !threatened) return;
    c.memo.panicked = 1;
    // Flaw: pulls reserves inward; the outer rings (the way out) thin and stop refilling.
    const inner = [R - 1, R - 2].filter((i) => i >= 0);
    for (let i = 0; i < Math.floor(R / 2); i++) {
      const r = world.rings[i]!;
      r.starved = true;
      const give = Math.floor(r.reserves / 2);
      r.reserves -= give;
      if (give > 0 && inner.length) {
        world.transfers.push({ from: i, to: inner[i % inner.length]!, count: give, arriveTick: world.tick + COMMANDER_AI.transferDelay });
      }
    }
    say(world, events, 'Duryodhana panics and recalls reserves to the inner rings! The outer rings thin.');
  },
};

export function runCommanders(world: WorldState, events: SimEvent[]): void {
  for (const c of world.commanders) {
    const u = world.units[c.unitId]!;
    if (!isAlive(u)) continue;
    if (c.bowDisabledTicks > 0 && --c.bowDisabledTicks === 0) {
      c.parts.bow = 80;
      events.push({ tick: world.tick, type: 'commander', text: `${c.name} takes up a new bow` });
    }

    // Movement: duel/rampage chase Arjuna's angle, otherwise drift back to the post slot.
    if (c.ring < ringCount(world) && canMove(c) && --c.moveTimer <= 0) {
      c.moveTimer = COMMANDER_AI.moveInterval;
      const ring = world.rings[c.ring]!;
      const target = c.mode === 'post' ? c.postSlot : nearestSlot(ring, world.player.theta);
      stepToward(world, c, target);
    }

    if (--c.decisionTimer > 0) continue;
    c.decisionTimer = COMMANDER_AI.decisionInterval * (c.id === 'kripa' ? COMMANDER_AI.kripaIntervalMult : 1);
    if (u.stunned > 0) continue;
    brains[c.id](world, c, events);
  }
}

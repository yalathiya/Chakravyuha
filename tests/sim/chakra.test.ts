import { describe, expect, it } from 'vitest';
import {
  ARJUNA,
  createChakraWorld,
  hashWorld,
  isAlive,
  nearestSlot,
  playerCorridor,
  replay,
  slotAngle,
  step,
  type Action,
  type ReplayLog,
  type WorldState,
} from '../../src/sim';
import { angDiff, angDist } from '../../src/sim/geometry';

/** Steer Arjuna toward the open gate and in. */
function gatePolicy(world: WorldState): Action[] {
  const ring = world.rings[0]!;
  const gateSlot = ring.gateSlots[Math.floor(ring.gateSlots.length / 2)]!;
  const target = slotAngle(ring, gateSlot);
  const d = angDiff(world.player.theta, target);
  const angular = Math.abs(d) < 0.005 ? 0 : d > 0 ? 1 : -1;
  return [{ type: 'move', radial: Math.abs(d) < 0.04 ? 1 : 0, angular }];
}

function runUntil(world: WorldState, policy: (w: WorldState) => Action[], cond: (w: WorldState) => boolean, max = 3000) {
  for (let i = 0; i < max && !world.outcome && !cond(world); i++) step(world, policy(world));
}

function killUnit(world: WorldState, id: number) {
  const u = world.units[id]!;
  world.rings[u.ring]!.slots[u.slot] = -1;
  u.state = 'dead';
}

describe('formation setup', () => {
  it('builds 7 rings + core, with an open gate, Jayadratha beside it, Duryodhana in the core', () => {
    const w = createChakraWorld(42);
    expect(w.rings.length).toBe(8);
    expect(w.rings[7]!.isCore).toBe(true);
    const outer = w.rings[0]!;
    expect(outer.gateOpen).toBe(true);
    for (const k of outer.gateSlots) expect(outer.slots[k]).toBe(-1);
    const jay = w.commanders.find((c) => c.id === 'jayadratha')!;
    const jSlot = w.units[jay.unitId]!.slot;
    const nearGate = outer.gateSlots.some((k) => Math.min((k - jSlot + outer.slotCount) % outer.slotCount, (jSlot - k + outer.slotCount) % outer.slotCount) === 1);
    expect(nearGate).toBe(true);
    expect(w.commanders.find((c) => c.id === 'duryodhana')!.ring).toBe(7);
  });

  it('inner rings are denser (smaller slot spacing) and rings alternate rotation direction', () => {
    const w = createChakraWorld(1);
    const spacing = (i: number) => (2 * Math.PI * w.rings[i]!.radius) / w.rings[i]!.slotCount;
    expect(spacing(6)).toBeLessThan(spacing(0));
    expect(Math.sign(w.rings[0]!.baseAngVel)).toBe(-Math.sign(w.rings[1]!.baseAngVel));
  });

  it('supports 3..7 rings', () => {
    for (const rings of [3, 4, 5, 6, 7]) {
      const w = createChakraWorld(7, { rings });
      expect(w.rings.length).toBe(rings + 1);
      expect(w.commanders.some((c) => c.id === 'drona')).toBe(true);
    }
  });
});

describe('determinism', () => {
  it('same seed + same inputs = identical state', () => {
    const a = createChakraWorld(99);
    const b = createChakraWorld(99);
    for (let i = 0; i < 800; i++) {
      step(a, gatePolicy(a));
      step(b, gatePolicy(b));
    }
    expect(hashWorld(a)).toBe(hashWorld(b));
  });

  it('different seeds produce different formations', () => {
    expect(hashWorld(createChakraWorld(1))).not.toBe(hashWorld(createChakraWorld(2)));
  });

  it('replaying a recorded input log reproduces the battle exactly', () => {
    const live = createChakraWorld(5);
    const log: ReplayLog = { version: 1, seed: 5, config: {}, frames: [] };
    for (let i = 0; i < 600; i++) {
      const actions = gatePolicy(live);
      log.frames.push({ tick: live.tick + 1, actions });
      step(live, actions);
    }
    expect(hashWorld(replay(log, 600))).toBe(hashWorld(live));
  });
});

describe('rings and crossing', () => {
  it('rings rotate', () => {
    const w = createChakraWorld(3);
    const before = w.rings.map((r) => r.offset);
    for (let i = 0; i < 20; i++) step(w);
    w.rings.slice(0, -1).forEach((r, i) => expect(r.offset).not.toBe(before[i]));
  });

  it('Arjuna enters through the gate; Jayadratha seals it and ring 1 seals', () => {
    const w = createChakraWorld(11);
    runUntil(w, gatePolicy, (x) => x.player.entered);
    expect(w.player.entered).toBe(true);
    expect(playerCorridor(w)).toBe(1);
    expect(w.rings[0]!.gateOpen).toBe(false);
    expect(w.rings[0]!.sealed).toBe(true);
    for (let i = 0; i < 10; i++) step(w);
    // gate slots refill quickly from reserves
    const filled = w.rings[0]!.gateSlots.filter((k) => w.rings[0]!.slots[k]! >= 0).length;
    expect(filled).toBeGreaterThan(0);
  });

  it('a closed ring blocks Arjuna', () => {
    const w = createChakraWorld(11);
    runUntil(w, gatePolicy, (x) => x.player.entered);
    const ring1 = w.rings[1]!;
    // Make ring 2 (index 1) solid at Arjuna's angle and freeze it.
    ring1.frozen = 1000;
    ring1.angVel = 0;
    for (let i = 0; i < 200; i++) step(w, [{ type: 'move', radial: 1, angular: 0 }]);
    const k = nearestSlot(ring1, w.player.theta);
    if (ring1.slots[k]! >= 0) {
      expect(playerCorridor(w)).toBe(1);
      expect(w.player.r).toBeCloseTo(ring1.radius + ARJUNA.edgeMargin, 5);
    }
  });

  it('killing a unit opens a gap Arjuna can pass if he is quick', () => {
    const w = createChakraWorld(11);
    runUntil(w, gatePolicy, (x) => x.player.entered);
    const ring1 = w.rings[1]!;
    ring1.frozen = 1000;
    ring1.angVel = 0;
    // walk to the ring edge first
    for (let i = 0; i < 40; i++) step(w, [{ type: 'move', radial: 1, angular: 0 }]);
    // A real breach: the blocker and both neighbours removed, so close-ranks can't seal it.
    const k = nearestSlot(ring1, w.player.theta);
    for (const d of [-1, 0, 1]) {
      const s = (k + d + ring1.slotCount) % ring1.slotCount;
      if (ring1.slots[s]! >= 0) killUnit(w, ring1.slots[s]!);
    }
    ring1.reserves = 0;
    w.player.hp = 1e9;
    step(w, [{ type: 'move', radial: 1, angular: 0 }]);
    expect(w.player.crossing).not.toBeNull(); // crossing takes time...
    for (let i = 0; i < 30; i++) step(w, [{ type: 'move', radial: 1, angular: 0 }]);
    expect(playerCorridor(w)).toBe(2); // ...but he gets through
  });

  it('a single-warrior hole closes mid-crossing and throws Arjuna back', () => {
    const w = createChakraWorld(11);
    runUntil(w, gatePolicy, (x) => x.player.entered);
    const ring1 = w.rings[1]!;
    ring1.frozen = 1000;
    ring1.angVel = 0;
    w.player.hp = 1e9;
    for (let i = 0; i < 40; i++) step(w, [{ type: 'move', radial: 1, angular: 0 }]);
    const k = nearestSlot(ring1, w.player.theta);
    const n = ring1.slotCount;
    const neighbours = [(k + 1) % n, (k - 1 + n) % n].map((s) => ring1.slots[s]!);
    if (ring1.slots[k]! < 0 || neighbours.some((id) => id < 0 || w.units[id]!.kind === 'maharathi')) return;
    for (const id of neighbours) w.units[id]!.morale = 100;
    killUnit(w, ring1.slots[k]!);
    const hp0 = w.player.hp;
    for (let i = 0; i < 30; i++) step(w, [{ type: 'move', radial: 1, angular: 0 }]);
    expect(playerCorridor(w)).toBe(1);
    expect(w.player.hp).toBeLessThan(hp0);
  });
});

describe('formation self-healing', () => {
  it('close ranks pushes the gap away from Arjuna', () => {
    const w = createChakraWorld(11);
    runUntil(w, gatePolicy, (x) => x.player.entered);
    const ring1 = w.rings[1]!;
    ring1.frozen = 1000;
    const k = nearestSlot(ring1, w.player.theta);
    if (ring1.slots[k]! >= 0) killUnit(w, ring1.slots[k]!);
    ring1.reserves = 0; // isolate close-ranks from refill
    for (let i = 0; i < 40; i++) step(w, [{ type: 'move', radial: 0, angular: 0 }]);
    const gaps = ring1.slots.map((id, i) => (id < 0 ? i : -1)).filter((i) => i >= 0);
    const nearest = Math.min(...gaps.map((g) => angDist(slotAngle(ring1, g), w.player.theta)));
    expect(ring1.slots[k]).toBeGreaterThanOrEqual(0); // the original gap is filled
    expect(nearest).toBeGreaterThan(angDist(slotAngle(ring1, k), w.player.theta));
  });

  it('empty slots refill from reserves after a delay', () => {
    const w = createChakraWorld(4);
    const ring = w.rings[3]!;
    const before = ring.reserves;
    const id = ring.slots.find((x) => x >= 0 && w.units[x]!.kind !== 'maharathi')!;
    const slot = w.units[id]!.slot;
    killUnit(w, id);
    for (let i = 0; i < w.config.refillDelay + 5; i++) step(w);
    expect(ring.slots[slot]).toBeGreaterThanOrEqual(0);
    expect(ring.reserves).toBe(before - 1);
  });
});

describe('commanders', () => {
  function placeInCorridor(w: WorldState, corridor: number) {
    const outer = w.rings[corridor - 1]!;
    const inner = w.rings[corridor]!;
    w.player.entered = true;
    w.player.r = (outer.radius + inner.radius) / 2;
    w.rings[0]!.gateOpen = false;
  }

  it('Karna, provoked, leaves his post to duel', () => {
    const w = createChakraWorld(8);
    const karna = w.commanders.find((c) => c.id === 'karna')!;
    placeInCorridor(w, karna.ring + 1); // Karna's ring bounds the corridor (outer side)
    w.player.kills = 10;
    for (let i = 0; i < 40; i++) step(w);
    expect(karna.mode).toBe('duel');
  });

  it("Karna stranded: a broken wheel stops him moving", () => {
    const w = createChakraWorld(8);
    const karna = w.commanders.find((c) => c.id === 'karna')!;
    placeInCorridor(w, karna.ring + 1);
    w.player.kills = 10;
    karna.parts.wheel = 0;
    const slot0 = w.units[karna.unitId]!.slot;
    w.player.hp = 1e9;
    for (let i = 0; i < 100; i++) step(w);
    expect(w.units[karna.unitId]!.slot).toBe(slot0);
  });

  it('Drona trusts the heat pattern: a feint misdirects his priority', () => {
    const w = createChakraWorld(8);
    placeInCorridor(w, 2);
    w.intel.heat.fill(0);
    w.intel.heat[3] = 1000; // Arjuna "has been fighting" in bin 3
    w.player.hp = 1e9;
    const drona = w.commanders.find((c) => c.id === 'drona')!;
    drona.decisionTimer = 1;
    step(w);
    const binCenter = (3.5 * 2 * Math.PI) / w.intel.heat.length;
    expect(angDist(w.rings[2]!.priorityAngle, binCenter)).toBeLessThan(0.05);
  });

  it('Duryodhana panics on heavy losses: outer rings starve', () => {
    const w = createChakraWorld(8);
    w.player.entered = true;
    w.player.hp = 1e9;
    w.rings[0]!.gateOpen = false;
    // wipe out half the army
    let n = 0;
    for (const u of w.units) {
      if (isAlive(u) && u.kind !== 'maharathi' && !w.rings[u.ring]!.isCore && n++ % 2 === 0) killUnit(w, u.id);
    }
    for (const r of w.rings) r.reserves = 0;
    for (let i = 0; i < 40; i++) step(w);
    const dur = w.commanders.find((c) => c.id === 'duryodhana')!;
    expect(dur.memo.panicked).toBe(1);
    expect(w.rings[0]!.starved).toBe(true);
  });
});

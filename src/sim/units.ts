/** Warrior-level rules: attacking Arjuna, taking damage, dying, morale, fleeing, elephant rampage. */
import { ARJUNA, COMMANDER_AI, COMMANDER_PARTS, FORMATION_COLLAPSE, MORALE } from './config';
import { angDist } from './geometry';
import { chance, range } from './rng';
import type { Commander, SimEvent, Unit, WorldState } from './types';
import { boundingRings, distToPlayer, heatBin, isAlive, unitAngle } from './world';

export function commanderOf(world: WorldState, u: Unit): Commander | undefined {
  if (!u.commander) return undefined;
  return world.commanders.find((c) => c.id === u.commander);
}

/** Effective attack of a unit after morale, orders and commander disabling. */
export function effectiveAtk(world: WorldState, u: Unit): number {
  let atk = u.atk;
  if (u.morale < MORALE.waver) atk *= 0.5;
  const ring = world.rings[u.ring]!;
  if (ring.focusFire > 0) atk *= COMMANDER_AI.focusFireMult;
  const c = commanderOf(world, u);
  if (c) {
    if (c.parts.charioteer <= 0) atk *= COMMANDER_PARTS.charioteer.atkMult;
    if (c.bowDisabledTicks > 0) atk *= COMMANDER_PARTS.bow.atkMult;
    if (c.id === 'ashwatthama') atk *= 1 + world.tick * COMMANDER_AI.ashwatthamaGrowthPerTick;
    if (c.mode === 'rampage' || c.mode === 'duel') atk *= 1.25;
  }
  return atk;
}

export function damagePlayer(world: WorldState, amount: number, from: number, events: SimEvent[]): void {
  const p = world.player;
  let dmg = amount * world.config.enemyAtkMult * ARJUNA.armor * range(world.rng, 0.8, 1.2);
  if (p.defending) dmg *= ARJUNA.defendMult;
  p.hp -= dmg;
  p.chariot = Math.max(0, p.chariot - dmg * ARJUNA.chariotDamageShare);
  events.push({ tick: world.tick, type: 'playerHit', from, to: -1, amount: dmg });
}

/** Units on rings bounding Arjuna's corridor attack him when in range. */
export function unitAttacks(world: WorldState, events: SimEvent[]): void {
  for (const ri of boundingRings(world)) {
    const ring = world.rings[ri]!;
    for (const id of ring.slots) {
      if (id < 0) continue;
      const u = world.units[id]!;
      if (u.state !== 'holding' || u.stunned > 0) continue;
      if (u.cooldown > 0) continue;
      if (distToPlayer(world, u) > u.range) continue;
      u.cooldown = u.interval;
      damagePlayer(world, effectiveAtk(world, u), u.id, events);
    }
  }
}

function shockNeighbours(world: WorldState, u: Unit, amount: number, slots: number): void {
  const ring = world.rings[u.ring]!;
  for (let d = -slots; d <= slots; d++) {
    if (d === 0) continue;
    const id = ring.slots[(u.slot + d + ring.slotCount) % ring.slotCount]!;
    if (id < 0) continue;
    const n = world.units[id]!;
    if (isAlive(n)) n.morale = Math.max(0, n.morale - amount);
  }
}

function shockRing(world: WorldState, ringIdx: number, amount: number): void {
  const ring = world.rings[ringIdx];
  if (!ring) return;
  for (const id of ring.slots) {
    if (id < 0) continue;
    const n = world.units[id]!;
    if (isAlive(n)) n.morale = Math.max(0, n.morale - amount);
  }
}

export function removeUnit(world: WorldState, u: Unit, how: 'dead' | 'fled', events: SimEvent[], byPlayer: boolean): void {
  if (!isAlive(u)) return;
  const ring = world.rings[u.ring]!;
  if (ring.slots[u.slot] === u.id) ring.slots[u.slot] = -1;
  u.state = how;
  u.shiftLeft = 0;
  shockNeighbours(world, u, how === 'dead' ? MORALE.deathShock : MORALE.fleeShock, MORALE.deathShockSlots);
  if (byPlayer && how === 'dead') {
    world.player.kills++;
    world.intel.kills++;
    events.push({ tick: world.tick, type: 'kill', to: u.id });
  }

  const c = commanderOf(world, u);
  if (!c) return;
  world.intel.commandersKilled++;
  if (c.id === 'duryodhana') {
    world.coreDefeated = true;
    for (const r of world.rings) shockRing(world, r.index, MORALE.kingDeathAll);
    events.push({ tick: world.tick, type: 'commander', text: 'Duryodhana falls! The king is defeated. Now break out of the wheel.' });
  } else {
    shockRing(world, u.ring, MORALE.commanderDeathRing);
    shockRing(world, u.ring - 1, MORALE.commanderDeathAdjacent);
    shockRing(world, u.ring + 1, MORALE.commanderDeathAdjacent);
    events.push({ tick: world.tick, type: 'commander', text: `${c.name} has fallen. Ring ${u.ring + 1} is shaken.` });
  }
  // Ashwatthama's flaw: rage when a commander falls nearby.
  const ash = world.commanders.find((x) => x.id === 'ashwatthama');
  if (ash && ash !== c && isAlive(world.units[ash.unitId]!) && Math.abs(ash.ring - u.ring) <= 2) {
    ash.memo.anger = 1;
  }
}

/** Arjuna damages a unit. Records attack heat (what the commanders "see"). */
export function damageUnit(world: WorldState, u: Unit, dmg: number, events: SimEvent[]): boolean {
  if (!isAlive(u)) return false;
  u.hp -= dmg;
  world.intel.heat[heatBin(world.player.theta, world.intel.heat.length)]! += dmg;
  events.push({ tick: world.tick, type: 'playerAttack', from: -1, to: u.id, amount: dmg });
  if (u.hp <= 0) {
    removeUnit(world, u, 'dead', events, true);
    return true;
  }
  return false;
}

function inAura(world: WorldState, u: Unit): { inside: boolean; strong: boolean } {
  const a = unitAngle(world, u);
  for (const c of world.commanders) {
    const cu = world.units[c.unitId]!;
    if (!isAlive(cu) || cu.ring !== u.ring || cu === u) continue;
    if (c.mode === 'rampage') continue; // a raging commander leads no one
    if (angDist(unitAngle(world, cu), a) < MORALE.auraAngle) return { inside: true, strong: c.id === 'kripa' };
  }
  return { inside: false, strong: false };
}

/** Morale regen, fleeing and elephant rampage. Also timers. */
export function unitUpkeep(world: WorldState, events: SimEvent[]): void {
  for (const u of world.units) {
    if (!isAlive(u)) continue;
    if (u.cooldown > 0) u.cooldown--;
    if (u.stunned > 0) u.stunned--;

    const aura = inAura(world, u);
    const cap = aura.inside ? MORALE.auraCap : MORALE.baseCap;
    const regen = aura.inside ? MORALE.auraRegen * (aura.strong ? 2 : 1) : MORALE.baseRegen;
    if (u.morale < cap) u.morale = Math.min(cap, u.morale + regen);
    if (u.kind === 'maharathi') continue;

    if (u.kind === 'elephant' && !u.rampaging && u.hp < u.maxHp * MORALE.rampageHpFrac) {
      if (chance(world.rng, MORALE.rampageChancePerTick)) {
        u.rampaging = true;
        const ring = world.rings[u.ring]!;
        for (const d of [-1, 1]) {
          const id = ring.slots[(u.slot + d + ring.slotCount) % ring.slotCount]!;
          if (id < 0) continue;
          const n = world.units[id]!;
          n.hp -= MORALE.rampageDamage;
          if (n.hp <= 0) removeUnit(world, n, 'dead', events, false);
        }
        shockNeighbours(world, u, MORALE.rampageShock, 2);
        events.push({ tick: world.tick, type: 'morale', text: `A wounded elephant rampages through ring ${u.ring + 1}!`, to: u.id });
        removeUnit(world, u, 'fled', events, false);
        continue;
      }
    }

    if (u.morale < MORALE.flee && chance(world.rng, MORALE.fleeChancePerTick)) {
      removeUnit(world, u, 'fled', events, false);
      events.push({ tick: world.tick, type: 'morale', text: `A ${u.kind} flees ring ${u.ring + 1}`, to: u.id });
    }
  }
}

/** Formation-level collapse check: too few warriors left, or morale broken. */
export function formationCollapsed(world: WorldState): boolean {
  let alive = 0;
  let morale = 0;
  for (const u of world.units) {
    if (!isAlive(u) || world.rings[u.ring]!.isCore) continue;
    alive++;
    morale += u.morale;
  }
  if (alive === 0) return true;
  const reserves = world.rings.reduce((s, r) => s + r.reserves, 0);
  if ((alive + reserves) / world.initialUnits < FORMATION_COLLAPSE.aliveFrac) return true;
  return morale / alive < FORMATION_COLLAPSE.avgMorale;
}

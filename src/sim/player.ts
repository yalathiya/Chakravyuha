/** Arjuna: action handling, movement and ring crossing, resources. */
import { ARJUNA, COMMANDER_PARTS } from './config';
import { angDist } from './geometry';
import { onCrossed } from './formation/chakra';
import type { Action, Astra, SimEvent, Unit, WorldState } from './types';
import { commanderOf, damageUnit } from './units';
import {
  boundingRings,
  distToPlayer,
  isAlive,
  isPassable,
  isTargetable,
  playerCorridor,
  unitAngle,
} from './world';

function invalid(world: WorldState, events: SimEvent[], text: string): void {
  events.push({ tick: world.tick, type: 'invalid', text });
}

/** Why a unit can't be shot right now, or null if it can. */
export function shotBlocker(world: WorldState, u: Unit | undefined): string | null {
  if (!u || !isAlive(u)) return 'target is not alive';
  if (!isTargetable(world, u)) return 'rings block the line of fire';
  if (distToPlayer(world, u) > ARJUNA.range) return 'out of range';
  return null;
}

export function applyActions(world: WorldState, actions: Action[], events: SimEvent[]): void {
  const p = world.player;
  for (const a of actions) {
    // Shield up means bow down: Arjuna cannot attack while defending.
    if (p.defending && (a.type === 'shoot' || a.type === 'volley' || a.type === 'charge' || a.type === 'disable')) {
      if (a.type !== 'shoot') invalid(world, events, 'Cannot attack while defending: release Shift first');
      continue;
    }
    switch (a.type) {
      case 'move':
        p.intentRadial = a.radial;
        p.intentAngular = a.angular;
        break;
      case 'defend':
        if (p.defending && !a.on) {
          // Lowering the shield and raising the bow takes a moment.
          p.cd.shoot = Math.max(p.cd.shoot, ARJUNA.guardDownTicks);
          p.cd.volley = Math.max(p.cd.volley, ARJUNA.guardDownTicks);
          p.cd.charge = Math.max(p.cd.charge, ARJUNA.guardDownTicks);
          p.cd.disable = Math.max(p.cd.disable, ARJUNA.guardDownTicks);
        }
        p.defending = a.on;
        break;
      case 'shoot': {
        const u = world.units[a.targetId];
        const why = shotBlocker(world, u);
        const s = ARJUNA.shoot;
        if (why) invalid(world, events, `Cannot shoot: ${why}`);
        else if (p.cd.shoot > 0) break; // silent: holding the key just waits
        else if (p.arrows < s.arrows || p.stamina < s.stamina) invalid(world, events, 'Out of arrows or stamina');
        else {
          p.cd.shoot = s.cd;
          p.arrows -= s.arrows;
          p.stamina -= s.stamina;
          damageUnit(world, u!, s.dmg, events);
        }
        break;
      }
      case 'volley': {
        const v = ARJUNA.volley;
        if (p.cd.volley > 0) invalid(world, events, 'Volley not ready');
        else if (p.arrows < v.arrows || p.stamina < v.stamina) invalid(world, events, 'Not enough arrows or stamina for a volley');
        else {
          p.cd.volley = v.cd;
          p.arrows -= v.arrows;
          p.stamina -= v.stamina;
          for (const ri of boundingRings(world)) {
            for (const id of [...world.rings[ri]!.slots]) {
              if (id < 0) continue;
              const u = world.units[id]!;
              if (angDist(unitAngle(world, u), p.theta) < v.arc && distToPlayer(world, u) <= ARJUNA.range) {
                damageUnit(world, u, v.dmg, events);
              }
            }
          }
          events.push({ tick: world.tick, type: 'info', text: 'Arjuna looses a volley' });
        }
        break;
      }
      case 'charge': {
        const c = ARJUNA.charge;
        if (p.cd.charge > 0) invalid(world, events, 'Charge not ready');
        else if (p.stamina < c.stamina) invalid(world, events, 'Too tired to charge');
        else if (p.chariot < ARJUNA.damagedChariotThreshold) invalid(world, events, 'Chariot too damaged to charge');
        else {
          let target: Unit | undefined;
          let best = c.reach;
          for (const ri of boundingRings(world)) {
            for (const id of world.rings[ri]!.slots) {
              if (id < 0) continue;
              const u = world.units[id]!;
              const d = distToPlayer(world, u);
              if (d <= best) {
                best = d;
                target = u;
              }
            }
          }
          if (!target) invalid(world, events, 'No enemy close enough to charge');
          else {
            p.cd.charge = c.cd;
            p.stamina -= c.stamina;
            p.chariot = Math.max(0, p.chariot - c.chariotCost);
            p.hp -= c.selfDamage;
            events.push({ tick: world.tick, type: 'info', text: `Arjuna's chariot rams a ${target.kind}` });
            damageUnit(world, target, c.dmg, events);
          }
        }
        break;
      }
      case 'disable': {
        const u = world.units[a.targetId];
        const cmd = u ? commanderOf(world, u) : undefined;
        const d = ARJUNA.disable;
        const why = shotBlocker(world, u);
        if (!cmd) invalid(world, events, 'Only a maharathi can be disabled');
        else if (why) invalid(world, events, `Cannot target: ${why}`);
        else if (p.cd.disable > 0) break;
        else if (p.arrows < d.arrows || p.stamina < d.stamina) invalid(world, events, 'Out of arrows or stamina');
        else if (cmd.parts[a.part] <= 0) invalid(world, events, `${cmd.name}'s ${a.part} is already disabled`);
        else {
          p.cd.disable = d.cd;
          p.arrows -= d.arrows;
          p.stamina -= d.stamina;
          cmd.parts[a.part] = Math.max(0, cmd.parts[a.part] - d.dmg);
          events.push({ tick: world.tick, type: 'playerAttack', from: -1, to: u!.id, amount: 0 });
          if (cmd.parts[a.part] <= 0) {
            const msg: Record<typeof a.part, string> = {
              charioteer: `${cmd.name}'s charioteer falls: his chariot cannot move`,
              bow: `${cmd.name}'s bow is cut: his attacks weaken for a while`,
              wheel:
                cmd.id === 'karna'
                  ? "Karna's chariot wheel sinks into the earth: he is stranded!"
                  : `${cmd.name}'s chariot wheel breaks: he cannot move`,
            };
            if (a.part === 'bow') cmd.bowDisabledTicks = COMMANDER_PARTS.bow.duration;
            events.push({ tick: world.tick, type: 'commander', text: msg[a.part] });
          }
        }
        break;
      }
      case 'astra':
        useAstra(world, a.astra, a.ring, events);
        break;
    }
  }
}

function useAstra(world: WorldState, astra: Astra, ringArg: number | undefined, events: SimEvent[]): void {
  const p = world.player;
  if (p.astras[astra] <= 0) return invalid(world, events, `The ${astra}astra is spent`);
  const bounds = boundingRings(world);
  const def = ARJUNA.astras;
  p.astras[astra]--;
  world.intel.astrasUsed++;
  if (astra === 'agneya') {
    const ri = ringArg !== undefined && bounds.includes(ringArg) ? ringArg : bounds[bounds.length - 1]!;
    const ring = world.rings[ri]!;
    for (const id of [...ring.slots]) {
      if (id < 0) continue;
      const u = world.units[id]!;
      if (angDist(unitAngle(world, u), p.theta) < def.agneya.arc) damageUnit(world, u, def.agneya.dmg, events);
    }
    for (const id of ring.slots) if (id >= 0) world.units[id]!.morale -= def.agneya.moraleShock;
    events.push({ tick: world.tick, type: 'astra', text: `Agneyastra! Fire sweeps across ring ${ri + 1}` });
  } else if (astra === 'vayavya') {
    for (const ri of bounds) {
      const ring = world.rings[ri]!;
      ring.frozen = def.vayavya.freeze;
      for (const id of ring.slots) {
        if (id < 0) continue;
        const u = world.units[id]!;
        if (angDist(unitAngle(world, u), p.theta) < def.vayavya.arc) u.stunned = Math.max(u.stunned, def.vayavya.stun);
      }
    }
    events.push({ tick: world.tick, type: 'astra', text: 'Vayavyastra! A storm wind halts the turning rings' });
  } else {
    for (const u of world.units) {
      if (isAlive(u) && distToPlayer(world, u) <= def.sammohana.radius) u.stunned = Math.max(u.stunned, def.sammohana.stun);
    }
    events.push({ tick: world.tick, type: 'astra', text: 'Sammohanastra! Warriors around Arjuna fall into a stupor' });
  }
}

/**
 * Move Arjuna. A ring can only be entered through a gap at his angle, and crossing takes time
 * (the ring has depth). While crossing he can't turn; if the gap at his angle closes (rotation or a
 * warrior closing ranks), he is thrown back to where he started and takes damage.
 */
export function movePlayer(world: WorldState, events: SimEvent[]): void {
  const p = world.player;
  const cfg = world.config;
  const m = ARJUNA.edgeMargin;
  const speedMult = p.chariot < ARJUNA.damagedChariotThreshold ? ARJUNA.damagedChariotSpeedMult : 1;
  p.lastTheta = p.theta;

  if (p.crossing) {
    const x = p.crossing;
    const ring = world.rings[x.ring]!;
    const wantDir = x.inward ? 1 : -1;
    if (p.intentRadial !== wantDir) {
      // Arjuna pulls back out of the breach.
      p.r = x.startR;
      p.crossing = null;
      return;
    }
    if (!isPassable(world, x.ring, p.theta)) {
      p.r = x.startR;
      p.crossing = null;
      p.hp -= ARJUNA.crushDamage;
      p.chariot = Math.max(0, p.chariot - ARJUNA.crushChariot);
      events.push({ tick: world.tick, type: 'blocked', text: `Ring ${x.ring + 1} closes on Arjuna: he is thrown back!`, amount: ARJUNA.crushDamage });
      return;
    }
    x.progress += ARJUNA.radialSpeed * speedMult;
    const total = world.config.crossDepth + 2 * m;
    const t = Math.min(1, x.progress / total);
    const endR = x.inward ? ring.radius - m : ring.radius + m;
    p.r = x.startR + (endR - x.startR) * t;
    if (t >= 1) {
      p.crossing = null;
      onCrossed(world, x.ring, x.inward, events);
    }
    return;
  }

  p.theta += (p.intentAngular * ARJUNA.angularSpeed * speedMult) / Math.max(p.r, 20);
  if (p.intentRadial === 0) return;
  const c = playerCorridor(world);
  let nr = p.r - p.intentRadial * ARJUNA.radialSpeed * speedMult;

  const tryCross = (ringIdx: number, inward: boolean, edgeR: number): boolean => {
    if (!isPassable(world, ringIdx, p.theta)) {
      if (Math.abs(p.r - edgeR) > 0.01) events.push({ tick: world.tick, type: 'blocked', text: `Ring ${ringIdx + 1} is closed here` });
      return false;
    }
    p.r = edgeR;
    p.crossing = { ring: ringIdx, inward, progress: 0, startR: edgeR };
    events.push({ tick: world.tick, type: 'info', text: `Arjuna drives into a gap in ring ${ringIdx + 1}...` });
    return true;
  };

  if (p.intentRadial > 0) {
    const inner = world.rings[c]!;
    if (inner.isCore) nr = Math.max(nr, inner.radius + 14);
    else if (nr < inner.radius + m) {
      if (tryCross(c, true, inner.radius + m)) return;
      nr = inner.radius + m;
    }
  } else if (c === 0) {
    nr = Math.min(nr, p.entered ? Infinity : cfg.outerRadius + 80);
    if (p.entered && nr > cfg.outerRadius + ARJUNA.exitDistance) p.exited = true;
  } else {
    const outer = world.rings[c - 1]!;
    if (nr > outer.radius - m) {
      if (tryCross(c - 1, false, outer.radius - m)) return;
      nr = outer.radius - m;
    }
  }
  p.r = nr;
}

export function playerUpkeep(world: WorldState): void {
  const p = world.player;
  for (const k of Object.keys(p.cd) as (keyof typeof p.cd)[]) if (p.cd[k] > 0) p.cd[k]--;
  p.stamina = Math.min(ARJUNA.stamina, p.stamina + (p.defending ? ARJUNA.staminaRegenDefend : ARJUNA.staminaRegen));
}

/** The single entry point that advances time. Mutates the world, returns this tick's events. */
import { runCommanders } from './commander';
import { closeRanks, processTransfers, refillRings, rotateRings, updateShifts } from './formation/chakra';
import { applyActions, movePlayer, playerUpkeep } from './player';
import type { Action, Outcome, SimEvent, WorldState } from './types';
import { formationCollapsed, unitAttacks, unitUpkeep } from './units';

const OUTCOME_TEXT: Record<Outcome, string> = {
  victory: 'VICTORY: Duryodhana defeated and Arjuna has broken out of the Chakravyuh!',
  broken: 'THE WHEEL BREAKS: the formation routs before Arjuna.',
  escaped: 'ESCAPED: Arjuna fought his way out, but the king still stands.',
  fallen: 'ARJUNA HAS FALLEN inside the Chakravyuh.',
  sunset: 'SUNSET: the battle ends for the day. The wheel still holds.',
};

export function step(world: WorldState, actions: Action[] = []): SimEvent[] {
  if (world.outcome) return [];
  const events: SimEvent[] = [];
  world.tick++;

  applyActions(world, actions, events);
  rotateRings(world);
  updateShifts(world);
  movePlayer(world, events);
  runCommanders(world, events);
  closeRanks(world);
  refillRings(world);
  processTransfers(world, events);
  unitAttacks(world, events);
  unitUpkeep(world, events);
  playerUpkeep(world);

  for (let i = 0; i < world.intel.heat.length; i++) world.intel.heat[i]! *= 0.996;

  let outcome: Outcome | null = null;
  const p = world.player;
  if (p.hp <= 0) outcome = 'fallen';
  else if (p.exited) outcome = world.coreDefeated ? 'victory' : 'escaped';
  else if (p.entered && formationCollapsed(world)) outcome = 'broken';
  else if (world.tick >= world.config.maxTicks) outcome = 'sunset';
  if (outcome) {
    world.outcome = outcome;
    events.push({ tick: world.tick, type: 'outcome', text: OUTCOME_TEXT[outcome] });
  }
  return events;
}

/** Recorded input logs and exact replays. Same seed + config + inputs = identical battle. */
import type { ChakraConfig } from './config';
import { createChakraWorld } from './formation/chakra';
import { step } from './step';
import type { Action, WorldState } from './types';

export interface InputFrame {
  tick: number; // the tick these actions are applied on
  actions: Action[];
}

export interface ReplayLog {
  version: 1;
  seed: number;
  config: Partial<ChakraConfig>;
  frames: InputFrame[];
}

export function replay(log: ReplayLog, untilTick = Infinity): WorldState {
  const world = createChakraWorld(log.seed, log.config);
  let fi = 0;
  while (!world.outcome && world.tick < untilTick) {
    const next = world.tick + 1;
    let actions: Action[] = [];
    while (fi < log.frames.length && log.frames[fi]!.tick <= next) {
      if (log.frames[fi]!.tick === next) actions = actions.concat(log.frames[fi]!.actions);
      fi++;
    }
    step(world, actions);
    if (fi >= log.frames.length && untilTick === Infinity) break;
  }
  return world;
}

/** FNV-1a hash of the full world state, for determinism checks. */
export function hashWorld(world: WorldState): string {
  const s = JSON.stringify(world);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

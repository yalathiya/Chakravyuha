/** How long does Arjuna survive standing still (no defending) in corridor 1 and in a deep corridor? */
import { DIFFICULTY, type Difficulty, type ChakraConfig } from '../../src/sim/config';
import { createChakraWorld } from '../../src/sim/formation/chakra';
import { step } from '../../src/sim/step';
import { newMemory, policies } from '../policies';

export function standstill(diff: Difficulty, extra: Partial<ChakraConfig> = {}, depth = 1, seeds = 8): number {
  let total = 0;
  for (let s = 1; s <= seeds; s++) {
    const w = createChakraWorld(s, { ...DIFFICULTY[diff], ...extra });
    const mem = newMemory(s);
    while (!w.outcome && w.player.deepest < depth) step(w, policies.breacher!(w, mem));
    step(w, [{ type: 'move', radial: 0, angular: 0 }, { type: 'defend', on: false }]);
    w.player.hp = w.config.arjunaHp;
    const t0 = w.tick;
    while (!w.outcome && w.tick - t0 < 6000) step(w, []);
    total += (w.tick - t0) / 10;
  }
  return total / seeds;
}

if (process.argv[1]?.includes('standstill')) {
  for (const d of ['learning', 'easy', 'normal', 'hard'] as Difficulty[]) {
    console.log(d.padEnd(9), 'outer corridor:', standstill(d, {}, 1).toFixed(0) + 's', ' deep corridor:', standstill(d, {}, d === 'learning' ? 2 : 4).toFixed(0) + 's');
  }
}

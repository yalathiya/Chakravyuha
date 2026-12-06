import { createChakraWorld } from '../../src/sim/formation/chakra';
import { step } from '../../src/sim/step';
import { newMemory, policies } from '../policies';
import { nearestSlot, playerCorridor } from '../../src/sim/world';
const name = process.argv[2] ?? 'feinter', seed = Number(process.argv[3] ?? 2), from = Number(process.argv[4] ?? 300), to = Number(process.argv[5] ?? 420);
const w = createChakraWorld(seed); const mem = newMemory(seed);
while (!w.outcome && w.tick < to) {
  const acts = policies[name]!(w, mem); const ev = step(w, acts);
  if (w.tick >= from && w.tick % 5 === 0) {
    const c = playerCorridor(w); const ring = w.rings[c]!; const k = nearestSlot(ring, w.player.theta);
    console.log(w.tick, 'c', c, 'r', w.player.r.toFixed(1), 'th', w.player.theta.toFixed(3), 'slot', k, ring.slots[k], 'refill', ring.refill[k], 'rsv', ring.reserves, JSON.stringify(acts), JSON.stringify(mem.data), ev.filter(e=>e.text).map(e=>e.text).join(' | '));
  }
}

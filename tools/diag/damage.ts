import { createChakraWorld } from '../../src/sim/formation/chakra';
import { step } from '../../src/sim/step';
import { newMemory, policies } from '../policies';
import { playerCorridor } from '../../src/sim/world';

const name = process.argv[2] ?? 'breacher';
const seed = Number(process.argv[3] ?? 1);
const w = createChakraWorld(seed);
const mem = newMemory(seed);
const byKind: Record<string, number> = {};
let attempts = 0, throws = 0, crossings = 0;
let lastSec = -1;
while (!w.outcome) {
  const ev = step(w, policies[name]!(w, mem));
  for (const e of ev) {
    if (e.type === 'playerHit') { const k = w.units[e.from!]!.kind; byKind[k] = (byKind[k] ?? 0) + e.amount!; }
    if (e.type === 'info' && e.text?.includes('drives into')) attempts++;
    if (e.type === 'blocked' && e.text?.includes('thrown back')) throws++;
    if (e.type === 'cross') crossings++;
  }
  const sec = Math.floor(w.tick / 50);
  if (sec !== lastSec) { lastSec = sec; console.log(`t=${(w.tick/10).toFixed(0)}s hp=${w.player.hp.toFixed(0)} corridor=${playerCorridor(w)} stam=${w.player.stamina.toFixed(0)} kills=${w.player.kills}`); }
}
console.log(w.outcome, 'dmg by kind', Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, Math.round(v)])), { attempts, throws, crossings });

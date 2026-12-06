/**
 * Headless emergence check: many battles × several play styles.
 * Usage: npm run batch -- [seeds=30] [rings=7] [difficulty=hard]
 */
import { DIFFICULTY, type Difficulty } from '../src/sim/config';
import { createChakraWorld } from '../src/sim/formation/chakra';
import { step } from '../src/sim/step';
import type { Outcome, WorldState } from '../src/sim/types';
import { newMemory, policies } from './policies';

const seeds = Number(process.argv[2] ?? 30);
const difficulty = (process.argv[4] ?? 'hard') as Difficulty;
const rings = Number(process.argv[3] || (DIFFICULTY[difficulty].rings ?? 7));

interface RunResult {
  outcome: Outcome;
  ticks: number;
  deepest: number;
  kills: number;
  hpLeft: number;
  commandersKilled: number;
  signature: string;
  orders: Record<string, number>;
}

export function runBattle(policyName: string, seed: number, ringCount = rings): { result: RunResult; world: WorldState } {
  const world = createChakraWorld(seed, { ...DIFFICULTY[difficulty], rings: ringCount });
  const policy = policies[policyName]!;
  const mem = newMemory(seed);
  const orders: Record<string, number> = {};
  while (!world.outcome) {
    const events = step(world, policy(world, mem));
    for (const e of events) {
      if (e.type === 'order' || e.type === 'commander') {
        const key = (e.text ?? '').split(' ').slice(0, 2).join(' ');
        orders[key] = (orders[key] ?? 0) + 1;
      }
    }
  }
  const signature = world.intel.crossings.map((c) => `${c.inward ? '>' : '<'}${c.ring}@${c.bin}`).join(' ');
  return {
    world,
    result: {
      outcome: world.outcome!,
      ticks: world.tick,
      deepest: world.player.deepest,
      kills: world.player.kills,
      hpLeft: Math.max(0, world.player.hp),
      commandersKilled: world.intel.commandersKilled,
      signature,
      orders,
    },
  };
}

function main() {
  const outcomes: Outcome[] = ['victory', 'broken', 'escaped', 'fallen', 'sunset'];
  const allSignatures = new Set<string>();
  let total = 0;
  console.log(`\nChakravyuh batch: ${seeds} seeds × ${Object.keys(policies).length} policies, ${rings} rings\n`);
  console.log(
    'policy'.padEnd(12) +
      outcomes.map((o) => o.padStart(8)).join('') +
      '  avgTime  deepest  kills  hpLeft  cmdKills  uniquePaths',
  );
  const orderTotals: Record<string, number> = {};
  for (const name of Object.keys(policies)) {
    const counts: Record<string, number> = {};
    let t = 0, d = 0, k = 0, hp = 0, ck = 0;
    const sigs = new Set<string>();
    for (let s = 1; s <= seeds; s++) {
      const { result: r } = runBattle(name, s);
      counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
      t += r.ticks; d += r.deepest; k += r.kills; hp += r.hpLeft; ck += r.commandersKilled;
      sigs.add(r.signature);
      allSignatures.add(r.signature);
      total++;
      for (const [o, n] of Object.entries(r.orders)) orderTotals[o] = (orderTotals[o] ?? 0) + n;
    }
    console.log(
      name.padEnd(12) +
        outcomes.map((o) => String(counts[o] ?? 0).padStart(8)).join('') +
        `  ${(t / seeds / 10).toFixed(0).padStart(5)}s  ${(d / seeds).toFixed(1).padStart(7)}  ${(k / seeds).toFixed(0).padStart(5)}  ${(hp / seeds).toFixed(0).padStart(6)}  ${(ck / seeds).toFixed(1).padStart(8)}  ${String(sigs.size).padStart(6)}/${seeds}`,
    );
  }
  console.log(`\nDistinct battle paths overall: ${allSignatures.size} of ${total} battles`);
  console.log('\nCommander reactions observed (count across all battles):');
  for (const [o, n] of Object.entries(orderTotals).sort((a, b) => b[1] - a[1]).slice(0, 20)) {
    console.log(`  ${String(n).padStart(6)}  ${o}…`);
  }
}

main();

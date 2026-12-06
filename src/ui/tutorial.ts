/**
 * Interactive tutorial: a guided first battle on the small 'learning' wheel. Each step says exactly what
 * to press and completes when the player has done it (or has already gone past it).
 */
import { angDist } from '../sim/geometry';
import type { Unit, WorldState } from '../sim/types';
import { slotAngle } from '../sim/world';
import type { BreachInfo } from './assist';

export interface TutorialFlags {
  pauseToggles: number;
  defendTicks: number;
  thrownBack: number;
  next: boolean; // the Next button was pressed (manual steps)
}

export interface TutorialCtx {
  world: WorldState;
  breach: BreachInfo | null;
  selected: Unit | undefined;
  flags: TutorialFlags;
}

export interface TutorialStep {
  title: string;
  text: string;
  /** Manual steps pause time and wait for the Next button. */
  manual?: boolean;
  done: (c: TutorialCtx) => boolean;
}

/** Rings actually broken (only counts completed crossings). */
const broken = (c: TutorialCtx) => c.world.player.deepest;

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Welcome, Arjuna',
    manual: true,
    text: `You are the <b>gold arrow</b> at the bottom. In front of you turns the <b>Chakravyuh</b>: rings of warriors
      rotating in opposite directions. This practice wheel has only 3 small rings and weak warriors.<br><br>
      Your goal: <b>reach Duryodhana at the centre, defeat him, and escape</b>. This tutorial shows you every move, one at a time.`,
    done: (c) => c.flags.next,
  },
  {
    title: 'Your status',
    manual: true,
    text: `Look at the <b>panel on the right</b>. It shows Arjuna's condition:<br>
      • <b>HP (health)</b>: every hit lowers it and it <b>never recovers</b>. At 0, Arjuna falls and you lose.
        Standing in a crossfire, you can fall in under a minute, so keep moving, and defend when you must.<br>
      • <b>Stamina</b>: energy. Each shot uses a little, and it recovers over time (faster while defending).<br>
      • <b>Chariot</b>: damaged by hits. Below 30 you move at half speed and cannot charge.<br>
      • <b>Arrows</b>: your ammunition. <b>Astras</b>: divine weapons, one use each.<br>
      Hover over any label (or the <i class="q">?</i>) to see what it means. A full <b>Glossary</b> is in the right panel.`,
    done: (c) => c.flags.next,
  },
  {
    title: 'Move along the outside',
    text: `Hold <kbd>A</kbd>/<kbd>←</kbd> (left) or <kbd>D</kbd>/<kbd>→</kbd> (right) to move around the wheel.<br>
      Line yourself up with the <b class="ok">green gate</b> (the small green circles). The gold box below tells you which way.`,
    done: (c) => {
      if (c.world.player.entered) return true;
      const ring = c.world.rings[0]!;
      const gate = slotAngle(ring, ring.gateSlots[Math.floor(ring.gateSlots.length / 2)]!);
      return angDist(c.world.player.theta, gate) < 0.04;
    },
  },
  {
    title: 'Enter the wheel',
    text: `Hold <kbd>W</kbd> (or <kbd>↑</kbd>) to drive forward through the gate. Keep holding until you are inside.`,
    done: (c) => c.world.player.entered,
  },
  {
    title: 'The gate has closed',
    manual: true,
    text: `The gate shut behind you (Jayadratha's boon). You are now in the <b>corridor</b> between ring 1 and ring 2.<br><br>
      Ring 2 in front of you is a wall of warriors. To pass, you must <b>open a gap</b>. The warriors you need to
      shoot are marked with <b class="bad">red numbered targets</b>.<br><br>
      Only the two rings around you can shoot you, and only they can be shot by you.`,
    done: (c) => c.flags.next,
  },
  {
    title: 'Shoot the blocker',
    text: `Hold <kbd>Space</kbd>. Arjuna automatically shoots the marked targets, <b>number 1 first</b>
      (the warrior directly in front of you).`,
    done: (c) => broken(c) >= 2 || (c.breach !== null && c.breach.status !== 'closed'),
  },
  {
    title: 'Widen the breach',
    text: `There's a gap, but the <b>neighbours</b> on each side will step in to close it while you pass.<br>
      Keep holding <kbd>Space</kbd> until no red targets remain, or press <kbd>Q</kbd> to <b>volley</b> several at once.`,
    done: (c) => broken(c) >= 2 || c.world.player.crossing !== null || (c.breach !== null && c.breach.status === 'open'),
  },
  {
    title: 'Drive through',
    text: `<b class="ok">Breach open!</b> Hold <kbd>W</kbd> and <b>keep holding</b> until you are through.
      Crossing takes a moment and you can't turn while crossing.<br>
      If the gap closes you're thrown back. Then just open a wider breach and try again.`,
    done: (c) => broken(c) >= 2,
  },
  {
    title: 'Defend',
    text: `Well done, ring 2 is broken. Now you stand between two rings, and <b>both can shoot you</b>:
      the ring ahead <i>and</i> the ring behind you (the one you just broke).<br>
      • Hold <kbd>Shift</kbd> to <b>defend</b>: about a third of the damage from every direction, and stamina recovers.
        But you <b>cannot shoot while defending</b>, so choose your moment.<br>
      • Hold <kbd>X</kbd> to <b>shoot back</b> at whoever behind you is hurting you most. <kbd>Q</kbd> volley hits both sides.<br>
      Try it: hold <kbd>Shift</kbd> for about 2 seconds.`,
    done: (c) => c.flags.defendTicks >= 20,
  },
  {
    title: 'Pause and think',
    text: `Any time you need to think, press <kbd>F</kbd> to <b>freeze time</b>. Press <kbd>F</kbd> again to resume.<br>
      (Try it now: press F twice.)`,
    done: (c) => c.flags.pauseToggles >= 2,
  },
  {
    title: 'Use an astra',
    text: `Astras are divine weapons, <b>one use each</b>. Press <kbd>2</kbd> for <b>Vayavyastra</b>: a storm wind stops
      the rings around you turning for a few seconds, which is perfect for breaching.<br>
      (<kbd>1</kbd> Agneya burns a wide arc, <kbd>3</kbd> Sammohana stuns everyone near you.)`,
    done: (c) => c.world.intel.astrasUsed > 0,
  },
  {
    title: 'Know your enemy',
    text: `The large <b style="color:#f0c040">gold circles</b> are maharathis (commanders). They react to how you fight.
      <b>Click one</b> to read his weakness in the panel on the right.<br>
      With a commander selected, <kbd>7</kbd>/<kbd>8</kbd>/<kbd>9</kbd> shoot his charioteer / bow / wheel.`,
    done: (c) => !!c.selected && c.selected.kind === 'maharathi',
  },
  {
    title: 'Finish the battle',
    text: `You know everything you need. Now:<br>
      1. Break the last ring (<kbd>Space</kbd> on the targets, then <kbd>W</kbd>).<br>
      2. In the centre, hold <kbd>Space</kbd> to strike <b>Duryodhana</b>.<br>
      3. Then fight your way <b>out</b>: the targets will show you the way, and <kbd>S</kbd> moves outward.`,
    done: (c) => c.world.outcome !== null,
  },
];

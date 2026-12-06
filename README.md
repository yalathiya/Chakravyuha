# Chakravyuha: break the wheel

A real-time strategy simulation built on the Mahabharata. You are **Arjuna**, and you must break the
**Chakravyuh**: seven rotating rings of warriors led by Drona, Karna, Kripa, Ashwatthama, Shalya,
Jayadratha and Duryodhana.

**There is no scripted solution.** The formation is a living system. Every warrior, ring and commander
reacts to what you do, so each decision changes the battle state and opens or closes new possibilities.

### ▶ [Play it live: chakravyuha-lilac.vercel.app](https://chakravyuha-lilac.vercel.app)

**📊 Presentation:** [slides (web)](https://chakravyuha-lilac.vercel.app/presentation/) · [PDF](docs/Chakravyuha-presentation.pdf)

It runs in the browser on desktop, with keyboard controls and nothing to install. Press **Enter** for the tutorial.

![Battle in progress](docs/screenshots/battle.png)

---

## Quick start (run locally)

Requires **Node.js 20+**.

```bash
git clone https://github.com/yalathiya/Chakravyuha.git
cd Chakravyuha
npm install
npm run dev        # open the URL it prints (http://localhost:5173)
```

On first launch, press **Enter** to start the **interactive tutorial**. It has 13 steps and takes about
a minute. Then choose a difficulty and click **New battle**.

| Command | What it does |
|---|---|
| `npm run dev` | Playable browser game |
| `npm test` | Simulation tests (determinism, replay, rules), 17 tests |
| `npm run typecheck` | TypeScript check |
| `npm run batch -- 50 7 normal` | Headless: 50 seeds × 7 AI player strategies, outcome-diversity report |
| `npm run playtest` | Automated "new player" in a headless browser that follows only on-screen hints (needs `npm run dev` running) |

---

## How to play

**Goal:** reach the core, defeat **Duryodhana**, and **get back out alive**. Like Abhimanyu, you can enter;
the hard part is surviving and escaping.

| Keys | Action |
|---|---|
| `W` `A` `S` `D` / arrow keys | Move: inward, left, outward, right (along your corridor) |
| `Space` | Shoot the red-marked breach targets (or the warrior you selected) |
| `X` | Shoot back at the ring **behind** you |
| `Q` / `E` | Volley (arc) / Charge (heavy hit) |
| `Shift` | Defend: about ⅓ damage, but you can't attack |
| `1` `2` `3` | Astras (one use each): **Agneya** (fire arc), **Vayavya** (stops rings turning), **Sammohana** (stun) |
| Click a commander, then `7` `8` `9` | Target their charioteer, bow or wheel |
| `F` / `G` / `R` | Pause (plan your move) / slow motion / restart |

All controls are shown on screen, and every term (HP, corridor, breach, sealed…) has a tooltip and a glossary entry.

![Interactive tutorial](docs/screenshots/tutorial.png)

### The core idea: reading the formation
- Rings **rotate in alternating directions**, so gaps drift and line up only briefly.
- You can cross a ring only through a **gap**, and crossing **takes time**. If the warriors close
  the gap mid-crossing, you are **thrown back** and take damage. Killing one warrior is not enough.
  You need a real breach that stays open long enough.
- The wheel **heals itself**. Neighbours close ranks and reserves refill holes. Every ring you pass becomes
  **sealed**, which makes it easy to enter and hard to exit.
- HP never recovers, and enemies hit hard. Arjuna can fall.

---

## Faithful formation behaviour

Each commander has a **personality and an exploitable flaw**, drawn from their character in the epic:

| Commander | Behaviour | Flaw you can exploit |
|---|---|---|
| **Jayadratha** | Holds the gate (his boon) and seals it once you enter | Never leaves the gate sector |
| **Shalya** | Master charioteer: speeds up or reverses his ring to carry gaps away | His horses tire, so the ring stalls after a boost |
| **Kripa** | Steady: tightens his ring, strong morale aura | Slow to decide |
| **Karna** | Proud duelist: leaves his post to challenge you | Baitable: lure him away, or break his chariot **wheel** to strand him |
| **Ashwatthama** | Grows stronger over time, orders focus fire | Rash: rampages when an ally falls, abandoning his ring |
| **Drona** | Architect: predicts your next crossing from your movement history | Feints mislead him |
| **Duryodhana** | The king: the army's morale anchor | Panics under pressure and pulls reserves inward, which weakens the outer (exit) rings |

Warriors have morale. Nearby deaths can make them waver or flee, and a wounded elephant may rampage
through its own line. These cascades are not scripted. They emerge from the rules.

**Outcomes:** Victory (defeat Duryodhana and escape), Formation broken (morale collapse), Escaped, Fallen, Sunset (time limit).

---

## Architecture

```
src/sim/      Pure, deterministic simulation: no DOM, no Math.random, no Date
  step.ts       step(state, actions): the only way time advances
  rng.ts        seeded PRNG: same seed + same inputs = same battle (replays)
  formation/    ring geometry, rotation, gate, sealing, refill
  units.ts      warrior rules: hold, close ranks, morale, flee, rampage
  commander.ts  commander AI: personalities and flaws
  player.ts     Arjuna: movement, crossing, combat, astras
  config.ts     every tunable number + difficulty presets
src/render/   Canvas renderer (read-only view of the sim)
src/ui/       Input, HUD, tutorial, hints, breach assist
tests/        Vitest: determinism, replay, crossing, refill, commander flaws
tools/        Headless batch simulator, 7 AI player policies, diagnostics, browser playtest bot
docs/         Vision, design spec, decision log, progress log
```

**Design choice:** the battle logic is fully separate from rendering. Every battle is reproducible
from its seed and input log, so it can be replayed, unit-tested and analysed headless.
The batch tool runs hundreds of battles with different AI strategies (aggressive, flanker, patient,
feinter, breacher, astra-heavy, random). It checks that **no single strategy dominates** and that outcomes stay diverse.

| Difficulty | Careful strategy wins | Charge-in strategy wins |
|---|---|---|
| Easy | ~100% | ~50% |
| Normal | ~90% | 0% |
| Hard | ~55% | 0% |

---

## Documentation
- [`docs/VISION.md`](docs/VISION.md): the concept and intent
- [`docs/design/chakra-vyuha.md`](docs/design/chakra-vyuha.md): full rule spec, kept in sync with the code
- [`docs/DECISIONS.md`](docs/DECISIONS.md): dated log of every design decision and the reason for it
- [`docs/PROGRESS.md`](docs/PROGRESS.md): milestones, playtest feedback log, what's next
- [`docs/Chakravyuha-presentation.pdf`](docs/Chakravyuha-presentation.pdf): project presentation (web version: `public/presentation/`)
- [`claude-sessions/`](claude-sessions/): the full Claude Code sessions used to build this project

## Status and roadmap
**Phase 1 (done):** the Chakra vyuha as a playable, tested, emergent simulation with a tutorial and assists.

**Next:**
1. Tune the Chakra from playtests.
2. More formations, each with its traditional characteristics (Padma, Makara, Garuda, Krauncha…).
3. Art, sound and story.

Built with TypeScript, Vite, HTML Canvas and Vitest, developed with Claude Code.

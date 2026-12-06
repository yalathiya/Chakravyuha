# Chakravyuh — project guide for Claude

A game where **Arjuna must break Mahabharata battle formations (vyuhas)**. The core goal is a
**faithful, emergent simulation** of how each formation behaves. There is **no fixed way to win**:
every player decision changes the battle state and the formation reacts to it.

## Start of every session (mandatory)
1. Read `docs/PROGRESS.md` (what's done, what's next, open questions).
2. Read `docs/DECISIONS.md` (the user's choices and the reasons; don't re-litigate them).
3. Read `docs/VISION.md` (intent) and `docs/design/chakra-vyuha.md` (current rule spec) when touching the sim.

## End of every work session (mandatory)
- Update `docs/PROGRESS.md` (done / in progress / next).
- Append new choices to `docs/DECISIONS.md`, with date and reason. Include the user's answers.
- Keep `docs/design/*.md` in sync with the rules in code.
- Commit with git.

## Architecture rules
- `src/sim/` is the **pure, deterministic simulation**. No DOM, no browser APIs, no `Math.random`, no
  `Date`. All randomness goes through `src/sim/rng.ts` (seeded). Same seed + same inputs = same battle.
- `src/sim/step.ts` `step(state, actions)` is the only way time advances (mutates state, returns events).
- `src/render/` and `src/ui/` only **read** sim state and send `Action`s. Rules never live there.
- `tools/` holds headless analysis (batch runs and player policies).
- All tunable numbers live in `src/sim/config.ts`.

## Commands
- `npm run dev`: playable browser prototype (Vite).
- `npm test`: Vitest sim tests (determinism and rules).
- `npm run typecheck`: TypeScript check.
- `npm run batch`: headless battles with different player policies and an outcome-diversity report.

## Work order (user's choice)
Chakra vyuha → test → optimise → other vyuhas → design and graphics. Story and daily challenges are out of scope for now.

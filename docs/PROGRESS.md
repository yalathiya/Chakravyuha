# Progress

_Last updated: 2026-12-06_

## Phase status
- **Phase 1 (Chakra vyuha prototype) submitted on 2026-12-06**: git tag `phase-1`.

## Milestones (Chakra vyuha prototype)
- [x] **M0 Setup:** git, Vite + TS + Vitest, context docs
- [x] **M1 Formation alive:** rings, slots, alternating rotation, gate, close-ranks, refill from reserves; canvas view
- [x] **M2 Arjuna enters:** actions (move, shoot, volley, charge, defend, 3 astras, disable commander parts),
      timed ring crossing with throw-back, ring sealing, Focus/pause + slow-mo, event log, replay save
- [x] **M3 Formation thinks:** 7 commanders with personality and flaw, morale/fleeing cascades, elephant rampage,
      Duryodhana panic, formation collapse
- [x] **M4 Emergence check (first pass):** `npm run batch` with 7 play styles; balance tuned once (see below)
- [x] **M4.5 Usability pass** (user feedback #1): Arjuna fixed at the bottom (rotating camera), on-screen key bar, contextual hint line, intro card
- [x] **M4.6 Onboarding pass** (user feedback #2): interactive tutorial, difficulty levels, breach assist (target markers + smart auto-aim), announcements/shake/hit flash, automated new-player playtest (`npm run playtest`)
- [ ] **M5 Human playtest** of the browser prototype ← **NEXT** (user is playtesting)

## Current balance snapshot (`npm run batch -- 30`, 7 rings)
| Style | Win | Fallen | Notes |
|---|---|---|---|
| breacher (reads refill timers, opens 3-wide breaches) | 30/30 | 0 | perfect-information bot; ~470 HP left, ~91 s |
| aggressive (punch straight in) | 1/30 | 29 | reaches ring 6, dies |
| flanker / astraHeavy / patient | 0/30 | 30 | |
| feinter (fake one sector, break another) | 0/30 | 30 | reaches ring ~3; travelling under fire is costly |
| random | 0/30 | 30 | |
Interpretation: decisions matter. Careless styles die, formation-reading wins. A human will be slower than the bot,
so real difficulty is probably "hard". Confirm by playtest before tuning further.

## Live deployment
- https://chakravyuha-lilac.vercel.app (Vercel project `chakravyuha`, static Vite build). Redeploy: `npx vercel deploy --prod`, or link the GitHub repo in Vercel so every push redeploys.

## What exists (files)
- `src/sim/`: pure deterministic sim (`step.ts` entry; `formation/chakra.ts`, `units.ts`, `player.ts`, `commander.ts`, `config.ts`)
- `src/render/canvas.ts`, `src/ui/game.ts`: browser prototype (placeholder visuals)
- `tests/sim/chakra.test.ts`: 17 tests (determinism, replay, crossing, close-ranks, refill, commander flaws)
- `tools/batch.ts`, `tools/policies.ts`: headless analysis (`npm run batch -- <seeds> <rings> <difficulty>`); `tools/diag/*.ts`: damage and trace diagnostics
- `tools/playtest.mjs`: automated new-player browser playtest with screenshots (needs `npm run dev` running)
- `tools/export-sessions.mjs` → `claude-sessions/`: redacted Claude Code session logs (re-run at the end of a session)
- `src/ui/assist.ts` (breach reading, auto-aim), `src/ui/tutorial.ts` (tutorial steps)

## Next (in the user's order)
1. User playtests (`npm run dev`) and gives feedback on feel, difficulty and readability.
2. Optimise and tune the Chakra from that feedback. Ideas waiting:
   - close-ranks should also pull from 2+ slots away (today it only uses immediate neighbours)
   - allies outside (Bhima etc.) blocked by Jayadratha's boon
   - units leaving the ring to chase Arjuna into the corridor (encirclement), which opens gaps
   - better diversity metric in batch (today: crossing ring@angle-bin signature)
3. Next vyuha (suggest Padma or Makara, to contrast with Chakra). Generalise `formation/` behind an interface first.
4. Design and graphics, then story.

## Playtest feedback log
- 2026-12-06 #1: "too hard to understand, controls must be visible; Arjuna should be at the bottom" → fixed in M4.5.
- 2026-12-06 #2: "still too hard to break the ring and understand; provide initial help" + "test it as a user, improve to make it convenient and engaging" → M4.6. Automated playtest found and fixed: tutorial falsely advancing when thrown back, core hint not telling the player to close in, auto-aim ignoring the king, tutorial start already aligned with the gate, targets shown before entering.

- 2026-12-06 #3: "how do I defend or hit back at the outer ring when inside?" + "mention arrow keys" → X Shoot back, rear-hit hint, tutorial text, arrow keys on the key bar and in help. Verified in the browser (X killed 5 on the rear ring in 3 s).

- 2026-12-06 #4: "explain HP and all terms" + "Arjuna doesn't die after many attacks, unrealistic" → tutorial 'Your status' step, hover tooltips (?) on all status/formation labels, Glossary panel; enemy damage raised ~3x (standing still on Easy: 8 min → under a minute), cannot shoot while defending + shield-lowering delay, floating damage numbers, smarter danger hints (defend while crossing/waiting, astras at low HP; defending doesn't heal). Playtests: tutorial won; Easy battle won in 2:33 with HP down to ~15%.

- 2026-12-06 #5: "when Arjuna returns, the arrow direction doesn't change" → the arrow faces the movement direction or goal (verified with screenshots: idle-escape = down, D = right, W = up, S = down).

## Open questions for the user
- After playtesting: is it too hard, too easy, or too slow? Is the formation's behaviour readable?

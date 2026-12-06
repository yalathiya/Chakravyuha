# Decision log

Newest at the bottom. Format: date: decision. **Why:** reason. (Source: user / Claude.)

- **2026-12-06**: The game is about breaking Mahabharata vyuhas, starting with the Chakravyuh. Arjuna is the
  player hero. (Source: user)
- **2026-12-06**: **No fixed solution.** Systemic and emergent design: rules, not scripted paths. **Why:** the user
  wants each decision to open new possibilities, with effectively unlimited possibilities. (Source: user)
- **2026-12-06**: **Daily challenges and story are out of scope** for now. The target is a faithful simulation of formation
  behaviour. (Source: user clarification)
- **2026-12-06**: Work order: Chakra → test → optimise → more vyuhas → design and graphics. (Source: user)
- **2026-12-06**: **Stack: TypeScript + Vite + Vitest + HTML Canvas.** The sim core in `src/sim/` is pure and engine-independent.
  **Why:** the user said "my logic must not be compromised by the technology". A pure TS core runs headless
  (tests and batch analysis) and can later be wrapped by Phaser, Godot, mobile, etc. (Source: Claude; the user deferred the tech choice)
- **2026-12-06**: **Time model: fixed-tick deterministic sim (10 ticks/sec)** shown in real time, with **Focus** (pause)
  and slow-motion so the player can make deliberate decisions. Inputs are recorded, so battles replay exactly.
  **Why:** combines real-time tension with meaningful decisions and keeps the logic testable. (Source: Claude, after the user
  stressed that real decisions matter)
- **2026-12-06**: Git repo initialised, with a commit per milestone. Context lives in `CLAUDE.md` + `docs/`, so any session on
  any device has full context. (Source: user)
- **2026-12-06**: Commanders get a **personality plus an exploitable flaw** (Karna baitable, Drona reacts to patterns and
  can be feinted, Duryodhana panics and recalls reserves, etc.). **Why:** an adaptive AI must stay beatable and
  readable. (Source: Claude)
- **2026-12-06**: **Crossing a ring takes time (~13 ticks); Arjuna can't turn mid-crossing, and a closing gap throws him back.**
  **Why:** with instant crossing, "kill one blocker, step through" won 10/10 in 39 s, which is not the Chakravyuh. Now a
  real breach and good timing are needed. (Source: Claude, from batch analysis)
- **2026-12-06**: **Commander refill orders don't stack** (the strongest applies). **Why:** stacking made refills ~4 ticks and the wheel
  unbreakable (every style died, mostly from being thrown back). (Source: Claude, from damage diagnostics)
- **2026-12-06**: Balance target for now: careless styles lose, formation-reading play wins narrowly. Final difficulty is set after
  the human playtest. (Source: Claude, pending user feedback)
- **2026-12-06**: UI shows readable formation cues: gap open/closed at your angle; orange empty slot = refill arrives before a crossing
  could finish. **Why:** emergent systems must be readable, or choices feel random. (Source: Claude)
- **2026-12-06**: **Camera keeps Arjuna fixed at the bottom of the screen, facing the centre.** The wheel turns around him.
  W = toward the centre (up), A/D = left/right on screen. **Why:** the user said the controls and view were hard to understand,
  and asked for Arjuna at the bottom for a better view. (Source: user)
- **2026-12-06**: **Controls always visible on screen:** a clickable key bar (bottom) with cooldowns, astra counts and disabled states; a
  contextual "what you can do now" hint line (top); a how-to-play intro card on first load (`#play` in the URL skips it).
  **Why:** the user found it too hard to understand. (Source: user)
- **2026-12-06**: **Interactive tutorial** (12 steps on a small 3-ring "learning" wheel). Each step says what to press and
  completes when it's done; the live hint is shown inside the card. **Why:** the user found it too hard to break a ring and to
  understand the game, and asked for initial help. (Source: user)
- **2026-12-06**: **Difficulty levels** Learning (tutorial) / Easy (default) / Normal / Hard (= the original balance). The levers are
  `arjunaHp`, `enemyAtkMult`, `crossDepth`, refill and close-ranks speed, rotation and reserves (`DIFFICULTY` in config.ts).
  Batch (7 rings, 20 seeds): Easy has most styles winning; Normal is mixed (careless styles die); Hard needs careful play only.
  (Source: Claude, after the user's feedback)
- **2026-12-06**: **Breach assist** on Tutorial/Easy/Normal: the warriors to shoot are marked with numbered red targets, and Space
  (nothing selected) shoots them in order; in the core it targets Duryodhana. **Off on Hard.** **Why:** shows the player *how*
  to break a ring, while Hard still rewards reading the wheel alone. (Source: Claude)
- **2026-12-06**: Rings are spread evenly between `outerRadius` and `innerRadius` (config), so small wheels don't leave a huge
  empty centre. While crossing, Arjuna counts as in his start corridor (fixes a false "ring broken" when thrown back).
  (Source: Claude, found by automated playtest)
- **2026-12-06**: Feedback effects: centre-screen announcements (ring broken, commanders, astras), screen shake when thrown back,
  red flash on heavy hits. **Why:** the user asked for it to be more engaging. (Source: user request, Claude design)
- **2026-12-06**: **Automated new-player playtest** (`npm run playtest -- <outDir> <url> [tutorial|battle]`): puppeteer-core drives
  headless Edge/Chrome, reads only the on-screen text and presses what it says, and saves screenshots. Results: tutorial completed
  (victory in ~52 s game time); an Easy 7-ring battle won in 1:27 following hints alone. **Why:** the user asked Claude to test as a
  user. (Source: user)
- **2026-12-06**: **"Shoot back" key X** (hold): shoots the warrior on the ring *behind* Arjuna who has hurt him most in the last
  ~4 s (else the nearest there). Hint shows "Hit from behind!" when the rear ring deals ≥ 30% of recent damage. The tutorial's
  Defend step explains that both rings around you can shoot you (Shift blocks all directions, X shoots back, Q volley hits both
  sides). **Why:** the user asked how to defend against or hit back at the outer ring while inside; Space auto-aim only targets
  the breach ahead. (Source: user question)
- **2026-12-06**: Arrow keys are shown alongside WASD on the key bar, in the tutorial and in the help. (Source: user)
- **2026-12-06**: **Every hit matters (realism).** Enemy damage raised (~2.5–5× depending on level); HP never recovers.
  Standing still undefended deep inside now kills in ~40–55 s (it was 1–3 min; 8 min in the outer corridor on Easy).
  **Why:** the user noticed Arjuna didn't die after many attacks, which is unrealistic. (Source: user)
- **2026-12-06**: **Cannot attack while defending; lowering the shield costs 4 ticks.** **Why:** with stronger enemies, defending had to
  become a real decision (attack and take full damage, or defend and stop attacking), not a free toggle. (Source: Claude, to keep
  decisions meaningful after the user's realism feedback)
- **2026-12-06**: Re-balanced levels with the batch bots (careful bot / charge-in bot win rates): Easy 100%/~50%, Normal ~90%/0%, Hard ~55%/0%.
  Hints guide survival: defend while crossing or waiting, astras at low HP, "health never recovers". (Source: Claude)
- **2026-12-06**: **All terms explained:** a tutorial "Your status" step (HP, stamina, chariot, arrows, astras); hover tooltips with a (?)
  on all status, inspector and formation labels; a Glossary panel (ring, corridor, gap/breach, crossing, close ranks, reserves, sealed,
  morale, maharathi, modes, astra, defend, seed). **Why:** the user asked that every term a player may not know be explained. (Source: user)
- **2026-12-06**: **Arjuna's arrow faces his movement** (up = inward, down = outward, sideways along the ring; idle = toward his goal,
  i.e. the centre, then the exit once Duryodhana falls), turning smoothly. **Why:** the user saw the arrow still pointing inward while
  Arjuna was escaping outward, which looked wrong. (Source: user)

## 2026-12-06: Claude sessions published in the repo
- User asked: "also add claude sessions in mentioned url" (hackathon submission, public repo).
- `tools/export-sessions.mjs` copies the session logs (main session plus subagents) into `claude-sessions/` as raw `.jsonl` plus a readable `.md`.
- Privacy: e-mails are redacted (except noreply@anthropic.com). Account/org/user IDs, found anywhere in the logs, are blanked. Extra private words are passed through the `REDACT_TERMS` env var and are **never committed**.
- The export is a snapshot. Re-run it and commit again when a session ends.

## 2026-12-06: Public README for evaluators
- User asked for a README "so evaluators can understand it properly". `README.md` covers the pitch, quick start, controls, how the formation behaves (commanders and their flaws), architecture, determinism and batch analysis, docs links and roadmap.
- Screenshots are in `docs/screenshots/` (intro, tutorial, battle), captured from the running game with headless Edge.

## 2026-12-06: Deployed on Vercel
- User asked to deploy on Vercel and mention it in the README. Deployed with the Vercel CLI as project `chakravyuha` (a lowercase name was required). Public URL: https://chakravyuha-lilac.vercel.app. The README links that alias because the other aliases contain the account's e-mail-derived team slug.
- `.vercel/` and `.env*` are git-ignored (CLI link data and OIDC token).

## 2026-12-06: Project presentation
- User asked to "prepare a presentation and add in github". 12-slide HTML deck in `public/presentation/index.html` (Vite copies it to the live site at `/presentation/`). PDF export in `docs/Chakravyuha-presentation.pdf` so it opens directly on GitHub. Linked from the README.
- Regenerate the PDF by printing the deck (headless Edge `page.pdf`, 1280×720) after editing the slides.

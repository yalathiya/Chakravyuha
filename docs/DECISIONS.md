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

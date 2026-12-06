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

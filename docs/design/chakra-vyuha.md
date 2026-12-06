# Chakra Vyuha: rule spec (v0)

Kept in sync with `src/sim/`. All numbers live in `src/sim/config.ts`.

## Geometry
- `R` concentric rings (default 7, configurable 3–7). Index **0 = outermost** and `R-1` = innermost.
  Plus a **core** ring (index `R`, small radius, does not rotate) holding **Duryodhana** and elite guards.
- Every ring has slots evenly spaced around it. Inner rings use tighter spacing (denser) and stronger troops.
- Rings **rotate at their own speed, alternating direction**. Gaps therefore drift, and gaps in two
  rings line up only briefly.
- The open ground between rings is a **corridor**. Corridor `c` lies between ring `c-1` and ring `c`
  (corridor 0 is outside the formation). Arjuna moves freely inside a corridor.

## Crossing a ring
- Arjuna can enter ring `i` only where **the slot nearest his angle is empty** (a gap).
- Gaps come from: the open gate (ring 0 only, at the start), killed warriors, fleeing warriors, and
  warriors in transit while shifting.
- **Crossing takes time**: (`crossDepth` + 2×`edgeMargin`) / `radialSpeed` ≈ 13 ticks. While crossing,
  Arjuna can't turn. The ring keeps rotating under him, and warriors keep closing ranks. If the slot at his
  angle stops being passable, he is **thrown back** to his start edge (`crushDamage` and chariot damage).
  Releasing the move key pulls him back out with no damage.
- Consequence: a one-warrior hole usually closes mid-crossing (close-ranks reacts in ≤ 12 ticks). A
  real breach (blocker plus both neighbours down, or neighbours stunned or wavering) and a refill timer
  longer than the crossing are needed. Brute force fails; reading the formation succeeds.
- Units fight only across a corridor they bound: **rings block line of fire**. Arjuna can shoot only the
  two rings bounding his corridor, and only those rings can hit him.

## Easy to enter, hard to exit
- Ring 0 starts with an **open gate** (a few empty slots) next to **Jayadratha**. The formation invites
  entry.
- When Arjuna crosses ring 0 inward, **Jayadratha seals the gate** (gate slots refill fast). Boon note:
  no ally may follow through the gate (allies are not in v0).
- Every ring Arjuna passes inward becomes **sealed**: faster refill and faster close-ranks. The way
  back out is harder than the way in.

## Warrior rules
- Kinds: foot, archer, elephant, ratha (chariot warrior), maharathi (commander).
- **Hold the slot.** Attack Arjuna when in range, if the unit's ring bounds his corridor.
- **Close ranks:** an empty slot near Arjuna's angle gets filled by the neighbour on the far side. The
  gap is pushed away from Arjuna. A unit takes some ticks to move, and its target slot stays passable
  during transit.
- **Refill from reserves:** each ring has a reserve pool. An empty slot refills after a delay while
  reserves remain. Delay = `refillDelay` × (sealed ? 0.7 : 1) × the strongest active commander order
  (tighten 0.65, or Drona's priority sector 0.55). **Orders don't stack.** Minimum 5 ticks.
  (Stacking was tried first, and it made refills about 4 ticks, so the wheel was unbreakable.)
- **Morale** (0–100): nearby deaths lower it. A commander's aura and time raise it.
  Below the waver threshold a unit does half damage and won't close ranks. Below the flee threshold it may **flee**, which
  opens a gap and shakes its neighbours (cascades are possible).
- **Elephants** badly wounded may **rampage**: they hurt their own neighbours and shake morale, then flee.

## Commanders (personality + flaw)
| Commander | Default ring | Behaviour | Exploitable flaw |
|---|---|---|---|
| Jayadratha | 0 (gate) | Seals the gate after entry; tightens ring 0 near the gate | Never leaves the gate sector |
| Shalya | 1 | Master charioteer: speeds up or reverses his ring so gaps slide away from Arjuna | His horses tire: after a boost the ring stalls briefly |
| Kripa | 2 | Steady: tightens his ring when Arjuna is near; strong morale aura | Slow to decide; never sends reinforcements |
| Karna | 3 | Proud duelist: leaves his post to challenge Arjuna | Baitable: chases Arjuna's angle, and his post sector loses his aura. Disable his **wheel** or charioteer to strand him |
| Ashwatthama | 4 | Grows stronger over time; orders focus fire | Rash: if a commander falls nearby he rampages after Arjuna and stops managing his ring |
| Drona | 5 | Architect: predicts Arjuna's next crossing and reinforces it; counters repeated patterns | Reacts to the **heat history**, so feints mislead him |
| Duryodhana | core | The king: a global morale anchor | **Panics** on heavy losses or a close threat, recalling reserves inward so the outer rings (the exit path) thin out |

Disabling (Arjuna shoots a commander's part): **charioteer** (commander can't move, attack −30%),
**bow** (attack −60% for a while), **wheel** (commander can't move).

## Arjuna
- HP, stamina, arrows, chariot integrity (a damaged chariot halves speed), astras (1 use each).
- Actions: move (radial in/out + angular), shoot target, volley (arc on both bounding rings), charge
  (heavy hit on the nearest ring unit), defend (big damage cut, stamina regen), disable a commander's part,
  astras:
  - **Agneyastra:** fire across a wide arc of one ring (heavy damage plus morale shock).
  - **Vayavyastra:** wind stops both bounding rings rotating for a while and stuns units in an arc.
  - **Sammohanastra:** stuns all units within a radius (no attacks, no close-ranks).

### Defend is a real trade-off
- Defending (Shift) cuts incoming damage to ×0.35 and speeds stamina recovery, but **Arjuna cannot attack while defending**.
- Lowering the shield delays attacks by `guardDownTicks` (4 ticks), so flicking Shift between shots is not free.
- HP **never recovers**. Standing still without defending in a deep corridor kills Arjuna in about 53 s (Easy), 50 s (Normal) or 41 s (Hard).

## Difficulty (`DIFFICULTY` in config.ts)
| Level | HP | Enemy damage × | Notes | Careful bot wins | Charge-in bot wins |
|---|---|---|---|---|---|
| learning (tutorial) | 2000 | 2.0 | 3 slow rings, few reserves, crossing very short | 100% | 100% |
| easy (default) | 1800 | 1.7 | slower rings and refills, short crossing | 100% | ~50% |
| normal | 1400 | 1.6 | | ~90% | 0% |
| hard | 1200 | 1.65 | original refill/close-ranks speeds, no assists | ~55% | 0% |

## Outcomes
- **Victory:** Duryodhana (core) defeated **and** Arjuna exits the formation.
- **Formation broken:** remaining strength or average morale collapses, and the army routs.
- **Escaped:** Arjuna exits without defeating the core.
- **Fallen:** Arjuna's HP reaches 0.
- **Sunset:** time limit reached with the formation still holding.

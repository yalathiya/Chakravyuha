# Vision

## What the user wants (in their words, summarised)
- A game based on the Mahabharata **Chakravyuh**: **Arjuna** has to defeat formations.
- **Real time, real decision making.** Not simple true/false choices. Every move leads to new
  consequences and new possibilities, so there are effectively unlimited possibilities.
- **There must be no fixed way to defeat a formation.** The player makes every decision themselves.
- The focus is **the game concept**: different types of vyuhas with their **real (traditional)
  characteristics**, each behaving authentically.
- **Not** a daily-challenge game (that was an early idea; the user clarified the target is simulating
  the formation's exact behaviour). **Story comes later.**
- Order: Chakra (wheel) first → test → optimise → more formations → design and graphics.
- The technology choice must not compromise the logic.

## Design principle: systemic, emergent gameplay
We don't author solutions. We author **rules**, and solutions emerge from their interaction:
1. **Warrior rules** (unit level): hold the slot, engage, close ranks, morale, flee, elephant rampage.
2. **Formation brain** (vyuha level): shape, rotation, gate, sealing, refill from reserves.
3. **Commander AI** (strategic): maharathis observe the player and adapt, each with a personality
   **and an exploitable flaw**.
4. **Player (Arjuna)**: movement, archery, volley, charge, defend, astras, disabling a commander's
   charioteer, bow or wheel.

Guardrails: outcomes must be **readable** (the player can predict reactions), the AI must be **beatable**,
and variety must be **meaningful** (different vyuhas need different strategies).

## Vyuha catalogue (future formations; traits are design interpretations of the tradition)
| Vyuha | Traditional idea | Mechanic idea |
|---|---|---|
| Chakra (wheel) | Rotating concentric rings, easy to enter, hard to exit | **Current prototype** |
| Padma (lotus) | Layered petals around a core | Petals open and close; attacking one folds its neighbours |
| Krauncha (heron) | Strong wings and beak, long neck | Wings encircle; the neck is the watched weak point |
| Garuda (eagle) | Sharp beak, wide wings | Beak strikes forward, wings flank |
| Makara (crocodile) | Two jaws | Lure into the mouth, jaws snap shut |
| Shyena (hawk) | Fast predator | Dives on isolated targets |
| Suchi (needle) | Narrow piercing column | Deep thrust, exposed sides |
| Shakata (cart) | Rectangular defensive box | Strong front, weak rear corners |
| Kurma (tortoise) | Defensive shell | Withdraws when hit; must be baited open |
| Mandala (circle) | All-round defence | No weak side; create one by drawing troops away |
| Vajra (thunderbolt) | Several prongs | Simultaneous multi-front strikes |
| Ardhachandra (crescent) | Horns envelop | Staying in the centre means being surrounded |
| Sarvatobhadra | Strong on all sides | Commanders cover each other |
| Chakrashakata | Wheel + cart + needle (Day 14, protecting Jayadratha) | Multi-layer combined rules |

# Pillared halls for long subsections — design

*2026-12-02. Part of Milestone 4 (room variety by subsection size).*

## Why

Like an art museum: smaller rooms for focused viewing, opening into a large
room for elaborate displays. Long subsections become one big hall instead of
a chain of small rooms split into "(cont.)" aisles. The article's structure
still holds: **one paragraph = one part of the hall**.

## Goals

- A subsection with **6 or more rooms' worth** of paragraphs becomes a
  **pillared hall** (side bays layout). 2–5 stays a room chain, as now.
- It feels like **one large, contiguous room**, not small rooms in one area:
  long views down the hall, nothing blocking the walkway.
- A **higher ceiling** than the rest of the wing, so walking in from the
  central hall feels like it opens up.
- Each paragraph's display block becomes a **floor-to-ceiling pillar**
  standing in the middle of the hall.
- **Plenty of space** to walk between the pillars and the bay walls.

## Non-goals (this step)

- The **single small room** for one-paragraph subsections. That's the next
  step, after this one is playtested.
- The race (start, goal, timer, win screen) comes later in Milestone 4.

## Anti-goals

- Bays deep or closed enough to feel like separate rooms.
- Pillars or bay walls crowding the walkway.
- Losing "doors sit next to their paragraph's text".

## Approaches considered

- **A. Side bays (chosen).** A wide walkway with a pillar per paragraph down
  the middle; shallow walls jut from both side walls to form bays, one pair
  per paragraph, holding its doors. You see the whole hall at once.
- **B. Freestanding partitions.** Partitions in the middle with doors on both
  faces. Rejected: they block the long view (losing the big-room feel) and
  make it harder to tell where one paragraph ends and the next begins.

## The design

```
 spine ─┐  ┌──────┬──────┬──────┬──────┬──────┬──────┐
        │  │ D  D │ D  D │  D   │ D D D│  D   │ P  D │   bay walls (short "fins")
        │  │      ╵      ╵      ╵      ╵      ╵      │
        └──┤   █      █      █      █      █      █  │   █ = pillar (display
           │      ╷      ╷      ╷      ╷      ╷      │       block, floor to
           │ D  P │ D  D │ D  D │  D   │ D  D │ D  D │       ceiling)
           └──────┴──────┴──────┴──────┴──────┴──────┘
             ¶1      ¶2     ¶3     ¶4     ¶5     ¶6
```

- **One slice per room's worth of paragraph.** Each paragraph (or each part
  of a paragraph with more than 12 links, as now) is a slice across the hall:
  a bay on each side wall plus its pillar in the middle. Slices are as long
  as room chain rooms are now (at least 7 m, longer when there are many
  doors), and doors are spread along the bay walls the same way, with
  pictures in the gaps.
- **Size** (my calls, to adjust in playtesting):
  - Inside width **12 m** (room chain rooms are 9 m).
  - Ceiling **6.5 m** (the rest of the wing is 4.5 m; the rotunda is 7.5 m).
  - Bay walls ("fins") between slices: **1.5 m** deep, full height, so
    they read as pilasters along the walls rather than room dividers.
    **Nothing connects the left and right fins** (no beam or arch across
    the hall): the opening between bays runs from floor to ceiling.
  - Pillar: the display block's footprint (2.6 × 1.6 m) running floor to
    ceiling, with a little trim at the top and bottom.
  - Space to walk: about **3.2 m** between a pillar and the fin tips beside
    it, and at least **5.4 m** between one pillar and the next.
- **Pillar faces** keep what display blocks show now: a picture on each of
  the four sides at eye level, with the paragraph's text panel under the
  picture facing the entrance (and the back for long paragraphs).
- **Pictures:** in the gaps between doors on the bay walls, on the fins'
  faces, on the hall's far wall, and beside the entrance doorway. My call:
  the tall walls also get a **high row of large pictures above the doors**,
  like a grand gallery. Spots fill in the same priority order and with the
  same repeat limits as now.
- **Very long subsections** (my call): a hall holds up to **10 slices**
  (about 70 m, already well past what fog lets you see). Longer ones continue
  in a "(cont.)" hall, as aisles do now, split evenly (13 → 7 + 6, not
  10 + 3).
- **Wing layout:** halls are wider than chains, so each position along the
  central hall becomes as wide as the widest aisle on its two sides. Walls
  next to a hall rise to its ceiling height. The aisle's name sign and
  doorway from the central hall stay as they are.
- **Directory signs** keep counting rooms as now (one per slice).

## Left to the builder

- Fin and pillar trim details, and exact picture sizes on fins and the high
  row.
- How the picture spot list is ordered within a slice (follow the room
  chain's: most visible first).
- Keeping `planRoomChains` / `buildRoomChain` as is, with a separate plan and
  build function for halls, as DESIGN.md §3.3 anticipates.

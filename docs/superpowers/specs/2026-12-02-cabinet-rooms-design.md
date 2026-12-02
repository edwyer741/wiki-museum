# Cabinet rooms for one-paragraph subsections — design

*2026-12-02. Part of Milestone 4 (room variety by subsection size).*

## Why

Like an art museum: small rooms for focused viewing of a smaller subject,
next to big halls for elaborate displays. Today a one-paragraph subsection
is a one-room chain, 7–26 m long, because its doors only go on two side
walls. That isn't small.

## Goals

- A subsection with **exactly one room** becomes a compact, square
  **cabinet room**.
- It stays small whatever the link count (0–8 doors).
- The display block in the center is the focus, with pictures hung densely
  around it: an intimate gallery.
- A paragraph with no links becomes a quiet reading room (display block and
  pictures).

## Non-goals

- Changing room chains (2–5 rooms) or pillared halls (6+).
- A lower ceiling (plaques sit just under 4.5 m).

## Approaches

- **A. Square cabinet (chosen).** Doors wrap around three walls.
- **B. Octagonal cabinet.** More distinctive, but more complex to build, and
  its smaller wall faces fit fewer pictures.

## The design

```
spine ─┐ ┌───────────┐
       │ │ D   P   D │
       └─┤ P  [¶]  P │   doors on the left, far and right walls
         │ D   P   D │
         └───────────┘
```

- **Size:** 9 m wide, like a chain room, and **at least 9 m deep**: square
  when there are few doors, a little deeper when there are 7–8.
- **Doors:** the far wall (the one you face as you walk in) takes up to 2
  doors first, since it's what you see on entering. The rest are shared
  between the two side walls, as evenly as possible. Clusters stay together
  on one wall.
- **Display block:** in the center, unchanged (pictures on all four sides,
  text on the front).
- **Pictures, hung salon-style:** where a wall has a gap of at least one
  picture's width, two pictures are stacked (lower and upper rows) instead
  of one, so the walls look full. Pictures also go on the entrance wall
  either side of the doorway, and in the far wall's gaps. Spots fill most
  visible first: display block, far wall, side walls (lower row, then upper
  row), entrance wall.
- **Repeats:** the same picture rules as now (never twice in one room).
- **Name sign and doorway** from the central hall: as for a room chain.

## Left to the builder

- Exact row heights and picture sizes for the stacked pairs (they must stay
  clear of the doors' plaques and the 4.5 m ceiling).
- The function names (a planning and a building function, alongside
  `layoutRoom` / `buildRoomChain`).

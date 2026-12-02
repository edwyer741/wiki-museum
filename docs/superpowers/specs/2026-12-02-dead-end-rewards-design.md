# Rewards at dead ends — design

*2026-12-02. Milestone 4 (museum build-out), piece 3.*

## Why

Reaching the end of an area should feel like a payoff, not a letdown, and
once you've explored part of a section it should be easy to get back to the
rotunda and choose another.

## Goals

- **A portal at the end of every room chain and pillared hall**, back to
  this article's rotunda.
- **A window at the end of each wing's central hall**, with a view outside.
- Both feel special: visible from a distance, clearly different from link
  doors.

## Non-goals

- Cabinets and reading rooms (single small rooms) stay as they are.
- Portals don't load another article and don't change the path log.
- Decoration for blank walls (piece 4).

## Approaches (placement)

- **A. Portals at aisle ends, a window at the central hall's end (chosen).**
  That's where you finish exploring, and where the walk back is longest.
- **B. One portal per wing, at the central hall's end, and windows at aisle
  ends.** Rejected: you'd still walk all the way back out of each aisle.

## The design

### Portal

- Replaces the middle picture on the dead-end wall; the two pictures beside
  it stay.
- A **stone archway** (chunkier than a door frame) around a **glowing,
  slowly swirling surface** (purple and gold, low-res like everything else)
  instead of a dark opening. It glows through the fog, so you can see it
  from down the aisle, a beacon for "the end is here".
- A plaque above in the door-plaque style: **"↩ Rotunda"**. Aiming at it
  shows "Portal · Back to the rotunda".
- **Walking into it:** a short fade ("Returning to · Rotunda"), then you're
  standing in the rotunda in front of the section you just left, facing the
  centerpiece. No loading, and the path log is unchanged.

### Window

- A large opening (about 4 m wide, from waist height up to 3.5 m) in the
  central hall's end wall, with a stone frame and a cross of stone bars,
  like an old museum window. You can't walk through it.
- Outside: a **painted landscape** (sky, distant hills, a tree line), drawn
  low-res, set several meters behind the glass so it shifts as you move,
  like a real view. **Fog doesn't apply to it**, so it's crisp.
- **Each wing shows a different time of day**: dawn, midday, dusk, night
  (stars and a moon), cycling through the wings. Wandering between wings,
  the windows hint that time and space don't quite add up here, which fits
  the museum's impossible layout.

## Builder's calls (as built)

- The window is 3 m wide, not 4: the central hall is only 4 m wide.
- The portal's opening is as wide as a door (2.2 m) and 2.5 m tall; the
  arch's bases are solid, so you walk in through the middle.
- Seeing further: things the fog doesn't touch (portals, window views) can
  be seen up to 45 m away; everything else still fades out by 17 m.

## Left to the builder

- Exact sizes of the archway, window frame and backdrop, and the landscape
  drawing.
- How the window hole is cut: one piece of wall with a hole, so no seams
  show (seams showed before with walls made of separate pieces).

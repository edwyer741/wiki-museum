# Longer skylights in the bigger rooms (short design)

**Why:** the user wants the museum brighter and airier. Today every
skylight is a fixed size whatever the room, so in a long room (20 m or
more) the one 2 m skylight is a small patch of light. Skylights should grow
with the room, a long band of daylight down a big room.

**Goal:** skylights stretch along the length of ordinary rooms, the gaps
between pillars in pillared halls, and each wing's central hall. Their
width stays as it is.

**Non-goals:** the entrance hallways and the one-room cabinets keep their
small skylights. No change to textures, colours or lighting.

**Anti-goals:** a skylight, its beam or its patch of light on the floor
must never reach a wall, a doorway or a pillar, or spill into the next
room.

**Approaches considered:**
- Stretch each existing skylight with its room (picked). One opening per
  room, same look as today, only longer.
- Several small skylights in a row in long rooms. Busier ceiling, more
  shapes for the PS1 wobble to crack along.
- Bigger squares. Hits the side walls in narrow rooms before it helps the
  long ones.

**Design (approved 2026-12-13):**
- Ordinary rooms: length along the room = room length − 5 m (2.5 m of
  plain ceiling at each end), at least 2 m. Width 2 m. So a 7 m room keeps
  its 2 × 2 m skylight; a 20 m room gets 15 m.
- Pillared halls: centred between two pillars, length = pillar-to-pillar
  distance − the pillar's depth (1.6 m) − 1.2 m clear at each end, at
  least 2 m. Width across the hall stays 3 m.
- Central halls: length 5 m (was 2.4 m), but never more than the spacing
  between skylights − 4 m, and at least 2.4 m. Width 1.6 m.
- The patch of light on the floor was 1.5 times the opening each way.
  That stays for openings up to 3 m; past that it is the opening + 1.5 m,
  so a long skylight's patch can't spill into a wall (a 15 m skylight
  keeps 1.75 m of plain floor at each end of its 20 m room). Small
  skylights look the same as before.

**Left to the builder:** where the sizing rules live (a small pure module
so they can be tested without three.js is the builder's call).

**Built on** the branch `longer-skylights`; main is untouched until the
user says to merge. Save point tag: `save-before-zen-look`.

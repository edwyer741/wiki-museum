// How big each skylight is. Skylights grow with the room they light, so a
// long room gets a long band of daylight, not one small patch.
// Lengths are along the room (m); widths are set where the skylight is built.

const ROOM_END_CLEAR = 2.5; // plain ceiling at each end of a room
const MIN_ROOM_SKYLIGHT = 2; // a short room keeps its 2 m square
const PILLAR_DEPTH = 1.6; // a pillar's depth along the hall (KIOSK_D)
const PILLAR_CLEAR = 1.2; // plain ceiling beside each pillar
const MIN_HALL_SKYLIGHT = 2;
const SPINE_SKYLIGHT = 5; // central hall skylights, when there's room
const SPINE_SKYLIGHT_GAP = 4; // ...keeping this much ceiling between them
const MIN_SPINE_SKYLIGHT = 2.4;
const SMALL_GLOW = 3; // up to this size, the floor glow is 1.5 times the opening
const LONG_GLOW_EXTRA = 1.5; // past it, only this much longer

// An ordinary room's skylight, over its display.
export function roomSkylightLength(roomLength) {
  return Math.max(MIN_ROOM_SKYLIGHT, roomLength - 2 * ROOM_END_CLEAR);
}

// A pillared hall's skylight between two slices: at = where the slices
// meet (distance from the spine); prevLength, nextLength = the two slices'
// lengths. Each pillar stands in the middle of its slice. Returns the
// skylight's centre u (distance from the spine) and its length.
export function hallSkylight(at, prevLength, nextLength) {
  const u = at + (nextLength - prevLength) / 4;
  const gap = (prevLength + nextLength) / 2;
  const length = Math.max(MIN_HALL_SKYLIGHT, gap - (PILLAR_DEPTH + 2 * PILLAR_CLEAR));
  return { u, length };
}

// A central hall's skylights, spaced this far apart (centre to centre).
export function spineSkylightLength(spacing) {
  return Math.max(MIN_SPINE_SKYLIGHT, Math.min(SPINE_SKYLIGHT, spacing - SPINE_SKYLIGHT_GAP));
}

// The patch of light on the floor under one side of an opening.
export function glowSize(size) {
  return size <= SMALL_GLOW ? size * 1.5 : size + LONG_GLOW_EXTRA;
}

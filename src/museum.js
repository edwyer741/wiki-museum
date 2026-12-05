// Turns an article (from wiki.js) into a 3D museum.
//
// Layout, seen from above:
//
//                 wing 2         wing 3
//                    \            /
//          wing 1 --- [ ROTUNDA ] --- wing 4        Sections go around the
//                    /     ^      \                 rotunda left to right,
//                 ...   entrance   ...              in article order.
//
// Each wing = a corridor + a central hall (the "spine") with side aisles, one
// aisle per subsection, alternating left and right:
//
//     corridor ──► [ spine ]──┬── aisle: subsection 1 (left)
//                             ├── aisle: subsection 2 (right) ...
//
// Each aisle is a "room chain": a row of small gallery rooms, one per
// paragraph, connected by doorways. In the middle of each room, a display
// block shows the paragraph's text (and pictures on its other sides). The
// doors for that paragraph's links are spread along the side walls, and the
// article's pictures fill the walls beside the doorways and any gaps. Links
// that sit right next to each other in the text (like "squid, cuttlefish
// and nautilus") become doors side by side.
//
//     spine ─┐  ┌──────────────┐  ┌──────────────┐
//            │  │  D D    P  D │  │  D    D    D │   ¶ = display block
//            └──┤     [¶]      ├──┤     [¶]      │   D = door
//               │P  D    D D  P│  │P   D D D    P│   P = picture
//               └──────────────┘  └──────────────┘
//
// Wings would overlap each other if they were all real at once. Instead, only
// the wing you're walking into exists. The hallways from the rotunda bend, so
// no line of sight reaches a wing before it switches (see buildHallway).
//
// A big subsection (6+ rooms) is a "pillared hall" instead: one tall open
// room, each paragraph's display block a pillar down the middle, its doors
// in bays along the walls (see buildPillaredHall). A one-paragraph
// subsection is a small square "cabinet" room (see buildCabinet). Other layouts only need
// their own planning (see planAisles) and building functions.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ps1, onWall } from './ps1.js';
import { Frame, WALL_T, gridLines, inHoles } from './geometry.js';
import {
  floorTexture, wallTexture, ceilingTexture, portalTexture, glowTexture,
  beamTexture,
} from './textures.js';
import {
  LabelSet, drawSign, drawPanel, panelSize, wrapText, loadPicture, PANEL, PANEL_LINES,
  directoryLayout, drawDirectory,
} from './labels.js';
import { sectionSummary, aisleCountLine } from './signs.js';

const ROTUNDA_H = 7.5; // rotunda ceiling height (m)
const BANNER_Y = 5.6; // height of the article title's center, above the centerpiece
const WING_H = 4.5; // wing ceiling height (m)
const MOUTH = 1.5; // half the width of rotunda doorways and corridors
const ROTUNDA_SIGN_W = 5.2; // a wing's name above its rotunda doorway
const ROTUNDA_SIGN_H = 2.0;
const ROTUNDA_DOOR_TOP = WING_H - 0.05; // a little below the hallway ceiling (see buildHallway)
const FOG_FAR = 28; // how far you can see (m): things fade into the haze by here

// Hallways from the rotunda to the wings: three small chambers, with two
// walls across the hallway that each leave a gap on alternate sides. You
// weave through them, and no line of sight passes both gaps, so the wing
// can't be seen from the rotunda. That's what lets every wing be built in
// the same space (they overlap; only the one you're in exists), with short
// hallways. (Checked: a sightline through both gaps needs the gaps to be
// further apart sideways than the hallway allows.)
const HALL = 2.4; // half the hallway's width
const CHAMBER = 3.2; // length of each chamber
const CORRIDOR = CHAMBER * 3; // whole hallway
const BAFFLE_END = 0.95; // where each cross wall stops; the gap (1.45 m) is beyond it
const DIRECTORY_ROWS = 7; // most subsections listed on a directory sign
const SPINE = 2; // half the width of a wing's central hall
const SLOT = 9.3; // space each aisle takes along the hall (9 m inside)
const HALF_IN = (SLOT - WALL_T) / 2; // half a room's inside width
const OPENING = 1.2; // half the width of doorways between rooms
const LINTEL_Y = 3.0; // height of doorways inside wings
const ON_WALL = WALL_T / 2 + 0.04; // how far wall items sit from a wall's center

// Room chain layout
const MAX_ROOMS = 5; // rooms per aisle before a "(cont.)" aisle starts
const DOORS_PER_ROOM = 8; // a paragraph with more links continues next room
const MAX_CLUSTER = 5; // longest row of side-by-side doors
// Doors and their plaques are big: the low resolution only lets big
// letters be read from a distance. Plaques sit just under the ceiling.
const DOOR_W = 2.2; // the dark opening
const DOOR_H = 2.7;
const DOOR_TRIM = 0.15; // width of the marble frame around it
const PLAQUE_W = 3.5;
const PLAQUE_H = 1.4;
const PLAQUE_TOP = DOOR_H + DOOR_TRIM + 0.05 + PLAQUE_H; // height of a plaque's top edge (4.3)
const DOOR_PITCH = PLAQUE_W + 0.2; // door spacing within a cluster (plaques never touch)
const CLUSTER_GAP = 3.0; // extra space between clusters
const DOOR_START = 1.0; // empty wall after a room's entrance
const DOOR_END = 1.0; // empty wall before a room's far wall
const MIN_ROOM = 7; // shortest room (room for the display in the middle)
const SIDE_SLOT = 2.0; // side-wall space for one picture
const PICTURE_GAP = 0.5; // space between a picture and its neighbors on a wall
const CROSS_SLOT = (OPENING + HALF_IN) / 2; // a picture beside a doorway
const DEAD_END_SLOT = HALF_IN - 1.35; // windows beside a dead end's portal
const MAX_REPEATS = 4; // most times one picture appears in one wing

// Rewards at dead ends: a portal back to the rotunda at the end of each
// room chain and pillared hall, and a window at the end of each central hall.
const PORTAL_H = 2.5; // the glowing opening (as wide as a door)
const PORTAL_TOP = 3.0; // top of the marble arch
const PORTAL_PLAQUE_W = 3.0;
const PORTAL_PLAQUE_H = 1.1;
const PORTAL_SPIN = 0.5; // how fast the swirl turns (radians per second)
const WINDOW_HALF = 1.5; // half the window's width
const WINDOW_BOTTOM = 0.9;
const WINDOW_TOP = 3.5;
// Big windows on both sides of each portal (the same bottom as above).
const DEAD_END_WINDOW_HALF = 0.9; // room chains: 1.8 m wide...
const DEAD_END_WINDOW_TOP = 3.6; // ...and 2.7 m tall
const HALL_WINDOW_HALF = 1.5; // pillared halls (taller): 3 m wide...
const HALL_WINDOW_TOP = 5.0; // ...and 4.1 m tall
// Skylights: openings in the ceiling with a short marble shaft above, so you
// see depth and then sky. A soft beam of light falls from each.
const SHAFT_H = 0.5; // how far the shaft goes up past the ceiling
const SHAFT_T = 0.12; // its walls' thickness
const OCULUS_R = 4.0; // the round opening over the rotunda: its light covers
// the whole title plaque (6 m wide) with room to spare, whichever way it turns
const SKYLIGHT_GAP = 9; // spacing of skylights down a central hall
const VIEW_FAR = 45; // how far fog-free things (portals) can be seen

// Pillared halls: a long subsection is one big room instead of a room chain.
// Each room's worth of a paragraph is a "slice" across the hall: a pillar
// (its display block, floor to ceiling) in the middle, and a bay on each
// side wall for its doors. Short walls ("fins") jut out between bays; nothing
// spans the hall, so it stays one open room.
const HALL_MIN_ROOMS = 6; // a subsection this big becomes a hall
const HALL_MAX_SLICES = 10; // longer ones continue in a "(cont.)" hall
const PILLARED_HALF = 6; // half the hall's inside width
const PILLARED_H = 6.5; // hall ceiling height (the rest of the wing is WING_H)
const FIN_D = 1.5; // how far fins jut out from the side walls
const FIN_T = 0.4; // fin thickness
const MIN_SLICE = 7; // shortest slice (keeps 5.4 m between pillars)
const HIGH_GAP = 3.5; // spacing of the high row of pictures above the doors
const HALL_CROSS = (OPENING + PILLARED_HALF) / 2; // pictures beside the entrance, windows beside the portal

// Cabinet rooms: a one-paragraph subsection is one small square room.
const CABINET_MIN = 9; // shortest (square: as deep as it is wide)
const CABINET_FAR_MARGIN = 0.75; // empty far wall at each corner
const READING_DEPTH = 6; // a reading room (no links) is shallower
const READING_GAP_T = 0.9; // far-wall pictures, this far from each corner

// The display in the middle of each room: a block with pictures on all
// sides. The side facing the entrance also has the paragraph's text, under
// its picture (press E to read it; it isn't meant to be read from afar).
const KIOSK_W = 2.6; // across the room
const KIOSK_D = 1.6; // along the room
const KIOSK_H = 3.0;
const PANEL_W = 2.4; // width of a text panel with nothing above it (m)
const SMALL_PANEL_W = 1.6; // width of a text panel under a picture

// How big a picture can be, and how high its center hangs, in each spot.
const SIDE_FIT = { w: 1.8, h: 1.8, y: 1.8 };
const CROSS_FIT = { w: 2.2, h: 2.2, y: 1.9 };
const KIOSK_TOP_FIT = { w: 2.3, h: 1.25, y: 2.2 }; // above text
const KIOSK_FULL_FIT = { w: 2.3, h: 2.5, y: 1.55 }; // a whole side
const KIOSK_END_FIT = { w: 1.35, h: 2.4, y: 1.6 };
const CENTERPIECE_FIT = { w: 2.0, h: 2.8, y: 1.75 }; // rotunda's middle
const HIGH_FIT = { w: 2.4, h: 1.4, y: 5.4 }; // a hall's high row, above the plaques
const FIN_FIT = { w: 1.1, h: 1.6, y: 1.9 }; // on the face of a fin
const SALON_LOW = { w: 1.8, h: 1.45, y: 1.25 }; // two pictures stacked in a cabinet
const SALON_HIGH = { w: 1.8, h: 1.45, y: 3.1 };
const FEATURE_FIT = { w: 2.6, h: 1.8, y: 2.8 }; // a reading room's main picture, above its text

// ---------------------------------------------------------------------------
// Planning: decide what goes where, before building anything.

function blockText(block) {
  return block.segments
    .map((s) => s.text)
    .join('')
    .replace(/ *\n */g, '\n')
    .replace(/\n+/g, '\n')
    .trim();
}

// The text panels for one room of a paragraph: up to two pages (the front
// and back of the display). If the text goes on, the last line says where.
function roomPages(block, part, parts) {
  const lines = wrapText(blockText(block), PANEL.font, PANEL.w - PANEL.pad * 2);
  const per = PANEL_LINES - 1; // leave a line for "continued..."
  const pages = [];
  for (let i = 0; i < lines.length; i += per) pages.push(lines.slice(i, i + per));
  if (!pages.length) return [];
  // A later room of a long list may have no text left: repeat the start.
  const repeat = part * 2 >= pages.length;
  const first = repeat ? 0 : part * 2;
  const shown = pages.slice(first, repeat ? 1 : first + 2).map((p) => [...p]);
  if (first + shown.length < pages.length) {
    const nextRoom = !repeat && part < parts - 1;
    shown.at(-1).push(nextRoom ? '… continued in the next room' : '… [E] to read more');
  }
  return shown;
}

// Splits a paragraph into rooms: up to DOORS_PER_ROOM doors each.
// The paragraph's pictures start in its first room.
function paragraphRooms(block) {
  const clusters = [];
  for (const c of block.clusters) {
    for (let i = 0; i < c.length; i += MAX_CLUSTER) clusters.push(c.slice(i, i + MAX_CLUSTER));
  }
  const groups = [[]];
  let count = 0;
  for (const c of clusters) {
    if (count + c.length > DOORS_PER_ROOM && count > 0) {
      groups.push([]);
      count = 0;
    }
    groups.at(-1).push(c);
    count += c.length;
  }
  return groups.map((group, part) => ({
    block,
    clusters: group,
    images: part === 0 ? [...(block.images ?? [])] : [],
    pages: roomPages(block, part, groups.length),
  }));
}

// --- Walls: doors first, then pictures in the gaps --------------------------

// Space between two neighbors on a wall: door clusters keep apart, so it's
// clear which doors belong together; pictures can sit closer.
const gapBetween = (a, b) => (a.cluster && b.cluster ? CLUSTER_GAP : PICTURE_GAP);

function wallLength(items) {
  return items.reduce((sum, it, i) => sum + it.width + (i ? gapBetween(items[i - 1], it) : 0), 0);
}

// The wall's door clusters with k picture spots spread among them.
function withPictures(clusters, k) {
  const slots = clusters.length + 1; // before, between and after the clusters
  const counts = new Array(slots).fill(0);
  for (let i = 0; i < k; i++) counts[Math.floor(((i + 0.5) * slots) / k)]++;
  const items = [];
  counts.forEach((n, s) => {
    for (let j = 0; j < n; j++) items.push({ width: SIDE_SLOT });
    if (clusters[s]) items.push(clusters[s]);
  });
  return items;
}

// Adds as many picture spots as fit without making the room longer, then
// spreads everything evenly along the wall.
function fillWall(clusters, span) {
  let items = clusters;
  for (let k = 1; k < 20; k++) {
    const more = withPictures(clusters, k);
    if (wallLength(more) > span) break;
    items = more;
  }
  const extra = (span - wallLength(items)) / Math.max(1, items.length);
  let t = DOOR_START + extra / 2;
  items.forEach((it, i) => {
    it.t = t;
    t += it.width + extra + (items[i + 1] ? gapBetween(it, items[i + 1]) : 0);
  });
  return items;
}

// Decides where the doors go, and lists the room's picture spots from most
// to least prominent. deadEnd: the last room of an aisle has a solid far
// wall, with a portal in the middle and a window on each side.
function layoutRoom(room, deadEnd) {
  // Doors: each cluster on the emptier side wall.
  const walls = [[], []];
  for (const cluster of room.clusters) {
    const w = wallLength(walls[0]) <= wallLength(walls[1]) ? 0 : 1;
    walls[w].push({ cluster, width: cluster.length * DOOR_PITCH });
  }
  room.length = Math.max(MIN_ROOM, DOOR_START + Math.max(...walls.map(wallLength)) + DOOR_END);
  room.walls = walls.map((items) => fillWall(items, room.length - DOOR_START - DOOR_END));

  // (A dead end's far wall is the portal back to the rotunda, with a window
  // on each side, so no pictures.)
  const far = deadEnd ? [] : [CROSS_SLOT, -CROSS_SLOT];
  room.spots = [
    ...far.slice(0, 1).map((z) => ({ kind: 'far', z })), // what you see as you walk in
    { kind: 'kiosk', face: 'front' },
    ...far.slice(1).map((z) => ({ kind: 'far', z })),
    { kind: 'kiosk', face: 'back' },
    { kind: 'kiosk', face: 'end', side: 1 },
    { kind: 'kiosk', face: 'end', side: -1 },
    { kind: 'entrance', z: CROSS_SLOT },
    { kind: 'entrance', z: -CROSS_SLOT },
  ];
  // Then the side-wall spots, alternating walls.
  const side = room.walls.map((items) => items.filter((it) => !it.cluster));
  for (let i = 0; i < Math.max(side[0].length, side[1].length); i++) {
    for (const items of side) if (items[i]) room.spots.push(items[i]);
  }
}

// The same for one slice of a pillared hall. first/last: the slice at the
// hall's entrance or far wall (the others have fins at both ends).
function layoutSlice(room, first, last) {
  const walls = [[], []];
  for (const cluster of room.clusters) {
    const w = wallLength(walls[0]) <= wallLength(walls[1]) ? 0 : 1;
    walls[w].push({ cluster, width: cluster.length * DOOR_PITCH });
  }
  room.length = Math.max(MIN_SLICE, FIN_T + DOOR_START + Math.max(...walls.map(wallLength)) + DOOR_END);
  // Doors and pictures on each bay wall, clear of the fins at both ends.
  room.walls = walls.map((items) => {
    const placed = fillWall(items, room.length - FIN_T - DOOR_START - DOOR_END);
    for (const it of placed) it.t += FIN_T / 2;
    return placed;
  });

  const high = [];
  const count = Math.max(1, Math.floor((room.length - FIN_T) / HIGH_GAP));
  for (let i = 0; i < count; i++) {
    const t = FIN_T / 2 + ((i + 0.5) * (room.length - FIN_T)) / count;
    for (const wall of [0, 1]) high.push({ kind: 'high', wall, t });
  }
  const fins = [];
  for (const wall of [0, 1]) {
    if (!last) fins.push({ kind: 'fin', wall, end: 1 }); // the fin ahead, facing back
    if (!first) fins.push({ kind: 'fin', wall, end: 0 }); // the fin behind, facing ahead
  }
  room.spots = [
    { kind: 'kiosk', face: 'front' },
    { kind: 'kiosk', face: 'back' },
    // (The far wall is the portal back to the rotunda, with a window on
    // each side, so no pictures.)
    { kind: 'kiosk', face: 'end', side: 1 },
    { kind: 'kiosk', face: 'end', side: -1 },
    ...fins,
    ...(first ? [{ kind: 'entrance', z: HALL_CROSS }, { kind: 'entrance', z: -HALL_CROSS }] : []),
  ];
  // Eye-level gaps between doors before the high row, so a picture-poor
  // article fills what you see first.
  const side = room.walls.map((items) => items.filter((it) => !it.cluster));
  for (let i = 0; i < Math.max(side[0].length, side[1].length); i++) {
    for (const items of side) if (items[i]) room.spots.push(items[i]);
  }
  room.spots.push(...high);
}

// The same for a cabinet room (a one-paragraph subsection): a small square
// room with doors on three walls, so it stays small. The far wall (what you
// see walking in) takes the first doors that fit (up to two); the rest go on the
// side walls. Gaps between doors get two pictures stacked (salon-style).
function layoutCabinet(room) {
  if (!room.clusters.length) {
    layoutReadingRoom(room);
    return;
  }
  const far = [];
  const walls = [[], []];
  const farSpan = HALF_IN * 2 - CABINET_FAR_MARGIN * 2;
  for (const cluster of room.clusters) {
    const item = { cluster, width: cluster.length * DOOR_PITCH };
    // The far wall fits two doors side by side, or one on its own (two
    // separate doors need a gap between them, which doesn't fit).
    if (wallLength([...far, item]) <= farSpan) {
      far.push(item);
    } else {
      const w = wallLength(walls[0]) <= wallLength(walls[1]) ? 0 : 1;
      walls[w].push(item);
    }
  }
  room.length = Math.max(CABINET_MIN, DOOR_START + Math.max(...walls.map(wallLength)) + DOOR_END);
  room.walls = walls.map((items) => fillWall(items, room.length - DOOR_START - DOOR_END));
  // Far wall: t runs across the room from the first side wall.
  room.far = fillWall(far, HALF_IN * 2 - CABINET_FAR_MARGIN * 2);
  for (const it of room.far) it.t += CABINET_FAR_MARGIN - DOOR_START;

  // Each gap gets a lower spot (the item itself) and an upper one.
  const gaps = (items) => items.filter((it) => !it.cluster);
  for (const it of [...room.far, ...room.walls.flat()]) if (!it.cluster) it.upper = { upper: true };
  const sides = room.walls.map(gaps);
  const alternate = (pick) => {
    const out = [];
    for (let i = 0; i < Math.max(sides[0].length, sides[1].length); i++) {
      for (const items of sides) if (items[i]) out.push(pick(items[i]));
    }
    return out;
  };
  room.spots = [
    { kind: 'kiosk', face: 'front' },
    ...gaps(room.far),
    { kind: 'kiosk', face: 'back' },
    { kind: 'kiosk', face: 'end', side: 1 },
    { kind: 'kiosk', face: 'end', side: -1 },
    ...alternate((it) => it),
    ...gaps(room.far).map((it) => it.upper),
    ...alternate((it) => it.upper),
    { kind: 'entrance', z: CROSS_SLOT },
    { kind: 'entrance', z: -CROSS_SLOT },
  ];
}

// A paragraph with no links: a shallow reading room. A bench stands in the
// middle instead of a display block, so it's clear at a glance there are no
// doors. The paragraph's picture and text hang on the far wall, between two
// stacked pairs of pictures; each side wall has one more pair.
function layoutReadingRoom(room) {
  room.reading = true;
  room.length = READING_DEPTH;
  room.walls = [0, 1].map(() => fillWall([], READING_DEPTH - DOOR_START - DOOR_END));
  const inside = HALF_IN * 2;
  room.far = [
    { width: SIDE_SLOT, t: READING_GAP_T },
    { width: SIDE_SLOT, t: inside - READING_GAP_T - SIDE_SLOT },
  ];
  for (const it of [...room.far, ...room.walls.flat()]) it.upper = { upper: true };
  const lower = [...room.far, ...room.walls.flat()];
  room.spots = [
    { kind: 'feature' }, // above the text, in the middle of the far wall
    ...lower,
    ...lower.map((it) => it.upper),
    { kind: 'entrance', z: CROSS_SLOT },
    { kind: 'entrance', z: -CROSS_SLOT },
  ];
}

// Hangs pictures in every spot of a wing's rooms:
//  1. The wing's own pictures, in (or as near as possible to) the room of
//     the paragraph they belong to.
//  2. Then the rest of the article's pictures, spread out, so the wing is
//     full of art. A picture repeats in a wing only when the article runs
//     out of others, at most MAX_REPEATS times, as far apart as possible,
//     and never twice in one room.
function hangPictures(rooms, pool) {
  const uses = new Map(); // file -> { count, last room index }
  const inRoom = (i, image) => rooms[i].spots.some((sp) => sp.image?.file === image.file);
  const hang = (i, spot, image) => {
    spot.image = image;
    const u = uses.get(image.file) ?? { count: 0, last: -Infinity };
    uses.set(image.file, { count: u.count + 1, last: i });
  };

  rooms.forEach((room, i) => {
    for (const image of room.images) {
      // This room first, then the nearest rooms on either side.
      for (let d = 0; d < rooms.length * 2; d++) {
        const j = i + (d % 2 ? -(d + 1) / 2 : d / 2);
        const spot = rooms[j]?.spots.find((sp) => !sp.image);
        if (spot && !inRoom(j, image)) {
          hang(j, spot, image);
          break;
        }
      }
    }
  });

  if (!pool.length) return;
  const levels = Math.max(...rooms.map((r) => r.spots.length));
  for (let level = 0; level < levels; level++) {
    rooms.forEach((room, i) => {
      const spot = room.spots[level];
      if (!spot || spot.image) return;
      let best = null;
      let bestScore = null;
      pool.forEach((image, k) => {
        const u = uses.get(image.file) ?? { count: 0, last: -Infinity };
        if (u.count >= MAX_REPEATS || inRoom(i, image)) return;
        // Least used first, then the one seen longest ago; the rotation
        // keeps neighboring rooms from all picking the same ones.
        const score = [u.count, -Math.abs(i - u.last), (k - i * 7 + pool.length * 1000) % pool.length];
        if (!bestScore || compare(score, bestScore) < 0) {
          best = image;
          bestScore = score;
        }
      });
      if (best) hang(i, spot, best);
    });
  }
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

// Groups a section's paragraphs into aisles: one per subsection. A big
// subsection is a pillared hall; others are room chains. Either continues
// in a "(cont.)" aisle when too long. pool: all the article's pictures.
export function planAisles(section, pool = []) {
  const groups = [];
  let group = { name: section.title, blocks: [] };
  for (const block of section.blocks) {
    if (block.type === 'heading') {
      if (group.blocks.length) groups.push(group);
      group = { name: block.text, blocks: [] };
    } else {
      group.blocks.push(block);
    }
  }
  if (group.blocks.length) groups.push(group);

  const aisles = [];
  const rooms = [];
  for (const g of groups) {
    const own = g.blocks.flatMap(paragraphRooms);
    rooms.push(...own);
    const hall = own.length >= HALL_MIN_ROOMS;
    const kind = hall ? 'hall' : own.length === 1 ? 'cabinet' : 'chain';
    // Long subsections split evenly (13 rooms -> 7 + 6, not 10 + 3).
    const parts = Math.ceil(own.length / (hall ? HALL_MAX_SLICES : MAX_ROOMS));
    for (let i = 0; i < parts; i++) {
      aisles.push({
        kind,
        name: i ? `${g.name} (cont.)` : g.name,
        rooms: own.slice(Math.round((i * own.length) / parts), Math.round(((i + 1) * own.length) / parts)),
      });
    }
  }
  for (const a of aisles) {
    const last = a.rooms.length - 1;
    a.rooms.forEach((room, r) => {
      if (a.kind === 'hall') layoutSlice(room, r === 0, r === last);
      else if (a.kind === 'cabinet') layoutCabinet(room);
      else layoutRoom(room, r === last);
    });
    a.length = a.rooms.reduce((sum, r) => sum + r.length, 0);
    a.width = a.kind === 'hall' ? PILLARED_HALF * 2 : HALF_IN * 2;
  }
  hangPictures(rooms, pool);
  return aisles;
}

// ---------------------------------------------------------------------------
// Shared materials and shapes (made once, used by every wing).

const TRIM_COLOR = 0xe8dcc4; // warm light marble

function makeShared() {
  const wallTex = wallTexture();
  const postX = (DOOR_W + DOOR_TRIM) / 2 - 0.01; // posts overlap the opening slightly
  const frameTop = DOOR_H + DOOR_TRIM;
  const portalTex = portalTexture();
  portalTex.center.set(0.5, 0.5); // it turns around its middle
  const frameParts = [
    new THREE.BoxGeometry(DOOR_TRIM, frameTop, 0.12).translate(-postX, frameTop / 2, 0),
    new THREE.BoxGeometry(DOOR_TRIM, frameTop, 0.12).translate(postX, frameTop / 2, 0),
    new THREE.BoxGeometry(DOOR_W + DOOR_TRIM * 2 - 0.02, DOOR_TRIM, 0.12).translate(0, frameTop - DOOR_TRIM / 2, 0),
  ];
  return {
    floor: ps1(new THREE.MeshLambertMaterial({ map: floorTexture(), side: THREE.DoubleSide })),
    ceiling: ps1(new THREE.MeshLambertMaterial({ map: ceilingTexture(), side: THREE.DoubleSide })),
    // Pillars, display blocks, frames, arches, bench legs, skylight shafts:
    // one solid, warm light marble.
    trim: ps1(new THREE.MeshLambertMaterial({ color: TRIM_COLOR })),
    wood: ps1(new THREE.MeshLambertMaterial({ color: 0x6a4424 })), // benches
    wall: (color) => ps1(new THREE.MeshLambertMaterial({ map: wallTex, color })),
    doorVoid: onWall(ps1(new THREE.MeshBasicMaterial({ color: 0x0a0610 }))),
    pictureFrame: onWall(ps1(new THREE.MeshLambertMaterial({ color: 0x4a3018 }))),
    doorFrameGeo: mergeGeometries(frameParts),
    doorVoidGeo: new THREE.PlaneGeometry(DOOR_W, DOOR_H).translate(0, DOOR_H / 2, 0),
    // Door plaques are as wide as doors in a row allow, and tall enough
    // for two lines of big text, so titles are readable from further away.
    doorLabelGeo: new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_H),
    doorHitGeo: new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_TOP).translate(0, PLAQUE_TOP / 2, 0),
    invisible: new THREE.MeshBasicMaterial({ visible: false }), // aimable, never drawn
    // Portals glow: no lighting, and the fog doesn't apply, so you can see
    // one from the far end of a long aisle.
    portalTex,
    // Light from skylights and windows: added on top of what's behind it,
    // so it brightens without hiding anything.
    beam: ps1(new THREE.MeshBasicMaterial({
      map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    })),
    floorGlow: ps1(new THREE.MeshBasicMaterial({
      map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false,
    })),
    trimInside: ps1(new THREE.MeshLambertMaterial({ color: TRIM_COLOR, side: THREE.BackSide })),
    portalSwirl: onWall(ps1(new THREE.MeshBasicMaterial({ map: portalTex, fog: false }))),
    portalSwirlGeo: new THREE.PlaneGeometry(DOOR_W, PORTAL_H).translate(0, PORTAL_H / 2, 0),
    portalPlaqueGeo: new THREE.PlaneGeometry(PORTAL_PLAQUE_W, PORTAL_PLAQUE_H),
    portalHitGeo: new THREE.PlaneGeometry(DOOR_W + 1.1, PORTAL_TOP + 1.2).translate(0, (PORTAL_TOP + 1.2) / 2, 0),
  };
}

// A flat mesh with its own material, whose image is drawn later (lazily).
function labelMesh(geometry) {
  return new THREE.Mesh(geometry, onWall(ps1(new THREE.MeshBasicMaterial())));
}

function wingColor(section, i, count) {
  if (section.seeAlso) return new THREE.Color(0xe0c070); // gold
  if (i === 0 && section.title === 'Introduction') return new THREE.Color(0xe8e0d0);
  return new THREE.Color().setHSL((i / Math.max(1, count)) * 0.85, 0.4, 0.66);
}

// ---------------------------------------------------------------------------
// Skylights.

// Rectangular skylights in a ceiling at height y: for each hole { x, z, w, d }
// (frame coordinates; w along x, d along z), a marble shaft going up, a beam
// of light down to the floor, and a patch of light where it lands. The
// ceiling itself is cut with frame.ceiling(..., holes).
function addSkylights(ctx, holes, y) {
  const { frame, shared } = ctx;
  for (const { x, z, w, d } of holes) {
    const t = SHAFT_T;
    const sy = y + SHAFT_H / 2;
    frame.box(shared.trim, x, sy, z - d / 2 - t / 2, w + t * 2, SHAFT_H + 0.1, t);
    frame.box(shared.trim, x, sy, z + d / 2 + t / 2, w + t * 2, SHAFT_H + 0.1, t);
    frame.box(shared.trim, x - w / 2 - t / 2, sy, z, t, SHAFT_H + 0.1, d);
    frame.box(shared.trim, x + w / 2 + t / 2, sy, z, t, SHAFT_H + 0.1, d);
    // The beam: an open square tube, a little narrower than the opening.
    const tube = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, y, 4, 1, true)
      .rotateY(Math.PI / 4)
      .scale(w * 0.92, 1, d * 0.92);
    frame.place(new THREE.Mesh(tube, shared.beam), x, y / 2, z, 0, 1);
    addFloorGlow(ctx, x, z, w * 1.5, d * 1.5);
  }
}

// ---------------------------------------------------------------------------
// Floors and ceilings.
//
// A wing's floor and ceiling (hallway, central hall, and the aisles off it)
// are built together on one grid, so wherever two parts meet, their corners
// match. (Built separately, each part had its own grid, and the PS1 wobble
// opened thin cracks along the joins.)

// Adds a part of the wing with a floor and a ceiling at WING_H, from
// (x1, z1) to (x2, z2), with skylight openings (see addSkylights).
function addSurfaces(ctx, x1, z1, x2, z2, holes) {
  ctx.surfaces.floors.push([x1, z1, x2, z2]);
  ctx.surfaces.ceilings.push([x1, z1, x2, z2]);
  ctx.surfaces.holes.push(...holes);
}

// Builds a wing's floor and ceiling: the hallway's part in hallFrame (always
// shown) and the rest in roomFrame (shown once you walk in). surfaces: the
// wing's parts (from addSurfaces); hall: the hallway's { floor, ceiling }
// rectangles. Returns the grid's lines across the wing (xs).
function buildWingSurfaces(hallFrame, roomFrame, shared, surfaces, hall) {
  const { floors, ceilings, holes } = surfaces;
  const rects = [...floors, ...ceilings, hall.floor, hall.ceiling];
  const xs = gridLines([
    ...rects.flatMap(([x1, , x2]) => [x1, x2]),
    ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2]),
  ]);
  const zs = gridLines([
    ...rects.flatMap(([, z1, , z2]) => [z1, z2]),
    ...holes.flatMap((h) => [h.z - h.d / 2, h.z + h.d / 2]),
  ]);
  const inside = ([x1, z1, x2, z2], x, z) => (
    x > Math.min(x1, x2) && x < Math.max(x1, x2) && z > Math.min(z1, z2) && z < Math.max(z1, z2)
  );
  const inAny = (list, x, z) => list.some((r) => inside(r, x, z));
  const open = (x, z) => inHoles(holes, x, z);

  hallFrame.grid(shared.floor, xs, zs, (x, z) => inside(hall.floor, x, z), 0, false);
  roomFrame.grid(shared.floor, xs, zs, (x, z) => inAny(floors, x, z) && !inside(hall.floor, x, z), 0, false);
  hallFrame.grid(shared.ceiling, xs, zs, (x, z) => inside(hall.ceiling, x, z) && !open(x, z), WING_H, true);
  roomFrame.grid(
    shared.ceiling, xs, zs,
    (x, z) => inAny(ceilings, x, z) && !inside(hall.ceiling, x, z) && !open(x, z), WING_H, true,
  );
  return xs;
}

// A soft patch of light on the floor.
function addFloorGlow(ctx, x, z, w, d) {
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), ctx.shared.floorGlow);
  glow.position.set(x, 0.02, z);
  ctx.frame.group.add(glow);
}

// ---------------------------------------------------------------------------
// Building one aisle as a room chain.
//
// The aisle runs away from the spine on side s (-1 = left, +1 = right),
// between the lines z = top and z = bottom. "u" = distance from the spine.

function buildRoomChain(ctx, aisle, s, top, bottom) {
  const { frame, shared, wallMat, colliders, readables, labels, section } = ctx;
  const H = WING_H;
  const mid = (top + bottom) / 2;
  const x = (u) => s * (SPINE + u);

  // A skylight over each room's display.
  let at = 0;
  const holes = aisle.rooms.map((room) => {
    at += room.length;
    return { x: x(at - room.length / 2), z: mid, w: 2, d: 2 };
  });
  addSurfaces(ctx, x(0), top, x(aisle.length), bottom, holes);
  addSkylights(ctx, holes, H);

  // Doorway from the spine, with the aisle's name above it.
  doorway(ctx, x(0), top, bottom);
  const sign = labelMesh(new THREE.PlaneGeometry(4.4, 1.1));
  frame.place(sign, s * (SPINE - ON_WALL), (LINTEL_Y + H) / 2, mid, -s, 0);
  labels.add(sign, () => drawSign(aisle.name));
  sign.userData.read = aisleSignInfo(ctx, aisle);
  readables.push(sign);

  let u = 0;
  aisle.rooms.forEach((room, r) => {
    const start = u;
    u += room.length;
    // Wall at the far end of the room: a doorway on, or a dead end.
    if (r < aisle.rooms.length - 1) doorway(ctx, x(u), top, bottom);
    else portalWallWithWindows(ctx, x(u), top, bottom, s, H, DEAD_END_SLOT, DEAD_END_WINDOW_HALF, DEAD_END_WINDOW_TOP);

    // The display in the middle of the room.
    buildKiosk(ctx, room, x(start + room.length / 2), mid, s, aisle.name);

    // Doors and pictures on the two side walls.
    const faces = [
      { z: top - ON_WALL, nz: -1 },
      { z: bottom + ON_WALL, nz: 1 },
    ];
    room.walls.forEach((items, w) => {
      const { z, nz } = faces[w];
      for (const { cluster, image, t, width } of items) {
        if (image) addPicture(ctx, image, x(start + t + width / 2), z, 0, nz, SIDE_FIT);
        cluster?.forEach((target, k) => {
          const dx = x(start + t + k * DOOR_PITCH + DOOR_PITCH / 2);
          addDoor(ctx, target, room.block, dx, z, nz);
        });
      }
    });

    // Pictures beside the far doorway (facing you as you walk in) and beside
    // the entrance (facing back the way you came).
    for (const spot of room.spots) {
      if (!spot.image) continue;
      if (spot.kind === 'far') addPicture(ctx, spot.image, x(u) - s * ON_WALL, mid + spot.z, -s, 0, CROSS_FIT);
      if (spot.kind === 'entrance') addPicture(ctx, spot.image, x(start) + s * ON_WALL, mid + spot.z, s, 0, CROSS_FIT);
    }
  });
}

// The display block in the middle of a room, at (kx, mid), with pictures on
// every side. The side facing the entrance also has the paragraph's text
// (under its picture); the back has the next part of a long paragraph.
// height: a pillar in a pillared hall goes up to the ceiling (its height).
function buildKiosk(ctx, room, kx, mid, s, name, height = KIOSK_H) {
  const { frame, shared, colliders, section } = ctx;
  if (height === KIOSK_H) {
    frame.box(shared.trim, kx, KIOSK_H / 2, mid, KIOSK_D, KIOSK_H, KIOSK_W, colliders);
    frame.box(shared.trim, kx, KIOSK_H + 0.06, mid, KIOSK_D + 0.24, 0.12, KIOSK_W + 0.24);
  } else {
    // A pillar, with a wider band at the floor and at the ceiling. It pokes
    // into the ceiling (and the bands past the floor and ceiling), so no two
    // surfaces lie flat against each other and flicker.
    frame.box(shared.trim, kx, (height + 0.25) / 2, mid, KIOSK_D, height + 0.25, KIOSK_W, colliders);
    // (Low enough to stay under the lowest picture, at 0.3 m.)
    frame.box(shared.trim, kx, 0.02, mid, KIOSK_D + 0.24, 0.24, KIOSK_W + 0.24);
    frame.box(shared.trim, kx, height - 0.1, mid, KIOSK_D + 0.24, 0.4, KIOSK_W + 0.24);
  }
  const fx = KIOSK_D / 2 + 0.04; // front and back faces
  const fz = KIOSK_W / 2 + 0.04; // end faces
  const read = { kind: 'text', title: name, section: section.title, block: room.block };
  const pictureOn = (face, side) => room.spots.find(
    (sp) => sp.kind === 'kiosk' && sp.face === face && (side === undefined || sp.side === side),
  )?.image;

  // Front (n = -s) and back (n = +s): a picture, with text under it if any.
  [['front', room.pages[0], -s], ['back', room.pages[1], s]].forEach(([face, lines, n]) => {
    const image = pictureOn(face);
    if (lines) addPanel(ctx, lines, kx + n * fx, mid, n, 0, read, !!image);
    if (image) addPicture(ctx, image, kx + n * fx, mid, n, 0, lines ? KIOSK_TOP_FIT : KIOSK_FULL_FIT);
  });
  for (const side of [1, -1]) {
    const image = pictureOn('end', side);
    if (image) addPicture(ctx, image, kx, mid + side * fz, 0, side, KIOSK_END_FIT);
  }
}

// A wooden bench on marble legs at (bx, bz), 2.4 m long. It runs along z
// (across a reading room, so you sit facing the far wall), or along x if
// alongX. (Dark wood, so it stands out from the floor.)
function buildBench(ctx, bx, bz, alongX = false) {
  const { frame, shared, colliders } = ctx;
  const [w, d] = alongX ? [2.4, 0.6] : [0.6, 2.4];
  frame.box(shared.wood, bx, 0.45, bz, w, 0.12, d, colliders); // seat
  for (const side of [-1, 1]) {
    if (alongX) frame.box(shared.trim, bx + side * 0.95, 0.2, bz, 0.2, 0.5, 0.45); // legs
    else frame.box(shared.trim, bx, 0.2, bz + side * 0.95, 0.45, 0.5, 0.2);
  }
}

// A text panel sized to its lines. Under a picture it's small and low;
// otherwise bigger and near eye level.
function addPanel(ctx, lines, x, z, nx, nz, read, underPicture) {
  const { frame, readables, labels } = ctx;
  const size = panelSize(lines);
  const scale = (underPicture ? SMALL_PANEL_W : PANEL_W) / PANEL.w;
  const pw = size.w * scale;
  const ph = size.h * scale;
  const top = underPicture ? 1.45 : Math.min(KIOSK_H - 0.3, 1.55 + ph / 2);
  const panel = labelMesh(new THREE.PlaneGeometry(pw, ph));
  frame.place(panel, x, top - ph / 2, z, nx, nz);
  labels.add(panel, () => drawPanel(lines));
  panel.userData.read = read;
  readables.push(panel);
}

// A framed picture at (x, z), facing (nx, nz), as big as `fit` allows.
function addPicture(ctx, image, x, z, nx, nz, fit) {
  const { frame, shared, readables, labels, section } = ctx;
  const w = Math.min(fit.w, fit.h * image.aspect);
  const h = w / image.aspect;
  // A dark frame: a ring around the picture, not a panel behind it (with a
  // panel behind, the two flickered against each other from afar). Its
  // inner edge matches the picture's edge exactly, so no gap shows.
  const b = 0.08; // frame width
  const ring = new THREE.Shape([
    new THREE.Vector2(-w / 2 - b, -h / 2 - b), new THREE.Vector2(w / 2 + b, -h / 2 - b),
    new THREE.Vector2(w / 2 + b, h / 2 + b), new THREE.Vector2(-w / 2 - b, h / 2 + b),
  ]);
  ring.holes.push(new THREE.Path([
    new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(-w / 2, h / 2),
    new THREE.Vector2(w / 2, h / 2), new THREE.Vector2(w / 2, -h / 2),
  ]));
  frame.place(new THREE.Mesh(new THREE.ShapeGeometry(ring), shared.pictureFrame), x, fit.y, z, nx, nz);
  // The picture itself; its spot shows the wall until it loads.
  const picture = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    onWall(ps1(new THREE.MeshBasicMaterial())),
  );
  frame.place(picture, x, fit.y, z, nx, nz);
  labels.add(picture, () => loadPicture(image.src));
  picture.userData.read = { kind: 'image', title: image.caption, section: section.title, image };
  readables.push(picture);
}

// A wall across the aisle at x = wx, with a doorway in the middle.
function doorway(ctx, wx, top, bottom, height = WING_H) {
  const { frame, wallMat, colliders } = ctx;
  const mid = (top + bottom) / 2;
  frame.wallWithDoorway(
    wallMat, wx, mid, 'z', Math.abs(top - bottom) / 2, height, OPENING, LINTEL_Y, colliders,
  );
}

// Building a cabinet room: one small square room for a one-paragraph
// subsection, with doors on three walls and pictures stacked two high.
//
//   spine ─┐ ┌───────────┐
//          │ │ D   P   D │
//          └─┤ P  [¶]  P │
//            │ D   P   D │
//            └───────────┘
function buildCabinet(ctx, aisle, s, top, bottom) {
  const { frame, shared, wallMat, colliders, readables, labels, section } = ctx;
  const H = WING_H;
  const room = aisle.rooms[0];
  const mid = (top + bottom) / 2;
  const x = (u) => s * (SPINE + u);
  const L = room.length;

  const holes = [{ x: x(L / 2), z: mid, w: 2, d: 2 }]; // a skylight in the middle
  addSurfaces(ctx, x(0), top, x(L), bottom, holes);
  addSkylights(ctx, holes, H);
  doorway(ctx, x(0), top, bottom);
  const sign = labelMesh(new THREE.PlaneGeometry(4.4, 1.1));
  frame.place(sign, s * (SPINE - ON_WALL), (LINTEL_Y + H) / 2, mid, -s, 0);
  labels.add(sign, () => drawSign(aisle.name));
  sign.userData.read = aisleSignInfo(ctx, aisle);
  readables.push(sign);
  frame.wall(wallMat, x(L), top, x(L), bottom, H, colliders);

  if (room.reading) {
    buildBench(ctx, x(L / 2), mid);
    // The paragraph's picture in the middle of the far wall, its text below.
    const feature = room.spots.find((sp) => sp.kind === 'feature')?.image;
    const lines = room.pages[0] && [...room.pages[0]];
    if (lines && room.pages.length > 1) lines.push('… [E] to read more');
    const read = { kind: 'text', title: aisle.name, section: section.title, block: room.block };
    if (lines) addPanel(ctx, lines, x(L) - s * ON_WALL, mid, -s, 0, read, !!feature);
    if (feature) addPicture(ctx, feature, x(L) - s * ON_WALL, mid, -s, 0, FEATURE_FIT);
  } else {
    buildKiosk(ctx, room, x(L / 2), mid, s, aisle.name);
  }

  // A wall gap: two pictures stacked, or one at the usual height if only
  // the lower spot got a picture.
  const gap = (it, px, pz, nx, nz) => {
    if (it.image) addPicture(ctx, it.image, px, pz, nx, nz, it.upper?.image ? SALON_LOW : SIDE_FIT);
    if (it.upper?.image) addPicture(ctx, it.upper.image, px, pz, nx, nz, SALON_HIGH);
  };

  // Side walls (t runs along the wall from the entrance).
  const faces = [
    { z: top - ON_WALL, nz: -1 },
    { z: bottom + ON_WALL, nz: 1 },
  ];
  room.walls.forEach((items, w) => {
    const { z, nz } = faces[w];
    for (const it of items) {
      if (!it.cluster) gap(it, x(it.t + it.width / 2), z, 0, nz);
      it.cluster?.forEach((target, k) => {
        addDoor(ctx, target, room.block, x(it.t + k * DOOR_PITCH + DOOR_PITCH / 2), z, nz);
      });
    }
  });

  // Far wall (t runs across the room from the first side wall).
  const fx = x(L) - s * ON_WALL;
  const fz = (t) => top - WALL_T / 2 - t;
  for (const it of room.far) {
    if (!it.cluster) gap(it, fx, fz(it.t + it.width / 2), -s, 0);
    it.cluster?.forEach((target, k) => {
      addDoor(ctx, target, room.block, fx, fz(it.t + k * DOOR_PITCH + DOOR_PITCH / 2), 0, -s);
    });
  }

  // Beside the entrance, facing back the way you came.
  for (const spot of room.spots) {
    if (spot.kind === 'entrance' && spot.image) {
      addPicture(ctx, spot.image, x(0) + s * ON_WALL, mid + spot.z, s, 0, CROSS_FIT);
    }
  }
}

// Building one aisle as a pillared hall: one tall open room. Each slice
// has a pillar in the middle and a bay on each side wall; fins jut out
// between bays (nothing spans the hall).
//
//   spine ─┐ ┌────┬────┬────┐
//          │ │ D  │ D  │ D  │   (fins = the short walls between bays)
//          └─┤ █    █    █  │   █ = pillar
//            │ D  │ D  │ D  │
//            └────┴────┴────┘
function buildPillaredHall(ctx, aisle, s, top, bottom) {
  const { frame, shared, wallMat, colliders, readables, labels, section } = ctx;
  const H = PILLARED_H;
  const mid = (top + bottom) / 2;
  const x = (u) => s * (SPINE + u);

  // Its floor joins the wing's floor; its ceiling is higher, so it's its own.
  ctx.surfaces.floors.push([x(0), top, x(aisle.length), bottom]);
  // Skylights down the middle, between the pillars.
  let at = 0;
  const holes = aisle.rooms.slice(0, -1).map((room) => {
    at += room.length;
    return { x: x(at), z: mid, w: 2, d: 3 };
  });
  frame.ceiling(shared.ceiling, x(0), top, x(aisle.length), bottom, H, holes);
  addSkylights(ctx, holes, H);

  // A few benches in the open middle, under every other skylight (between
  // two pillars), running parallel to the door walls. Only where the gap
  // between the pillars leaves room to walk around both ends.
  at = 0;
  aisle.rooms.slice(0, -1).forEach((room, i) => {
    at += room.length;
    // From the pillar's base trim (KIOSK_D + 0.24 across) to the skylight.
    const gap = Math.min(room.length, aisle.rooms[i + 1].length) / 2 - (KIOSK_D + 0.24) / 2;
    if (i % 2 === 0 && gap >= 1.2 + 0.6) buildBench(ctx, x(at), mid, true);
  });

  // Doorway from the spine (as tall as the hall, above the spine's ceiling),
  // with the aisle's name above it, and a far wall with a portal between
  // two big windows.
  doorway(ctx, x(0), top, bottom, H);
  const sign = labelMesh(new THREE.PlaneGeometry(4.4, 1.1));
  frame.place(sign, s * (SPINE - ON_WALL), (LINTEL_Y + WING_H) / 2, mid, -s, 0);
  labels.add(sign, () => drawSign(aisle.name));
  sign.userData.read = aisleSignInfo(ctx, aisle);
  readables.push(sign);
  portalWallWithWindows(ctx, x(aisle.length), top, bottom, s, H, HALL_CROSS, HALL_WINDOW_HALF, HALL_WINDOW_TOP);

  // The two bay walls: where their faces are, and which way they face.
  const faces = [
    { z: top - ON_WALL, nz: -1, face: top - WALL_T / 2 },
    { z: bottom + ON_WALL, nz: 1, face: bottom + WALL_T / 2 },
  ];
  const finDepth = FIN_D + WALL_T / 2; // from the wall's middle to the fin's tip

  let u = 0;
  aisle.rooms.forEach((room, r) => {
    const start = u;
    u += room.length;

    // Fins at the end of this slice (not after the last one): short bits of
    // wall, in the same finish as the walls they jut from.
    if (r < aisle.rooms.length - 1) {
      for (const { nz } of faces) {
        const wallZ = nz < 0 ? top : bottom;
        frame.box(wallMat, x(u), H / 2, wallZ + nz * (finDepth / 2), FIN_T, H + 0.5, finDepth, colliders);
      }
    }

    buildKiosk(ctx, room, x(start + room.length / 2), mid, s, aisle.name, H);

    room.walls.forEach((items, w) => {
      const { z, nz } = faces[w];
      for (const { cluster, image, t, width } of items) {
        if (image) addPicture(ctx, image, x(start + t + width / 2), z, 0, nz, SIDE_FIT);
        cluster?.forEach((target, k) => {
          addDoor(ctx, target, room.block, x(start + t + k * DOOR_PITCH + DOOR_PITCH / 2), z, nz);
        });
      }
    });

    for (const spot of room.spots) {
      if (!spot.image) continue;
      const { kind } = spot;
      if (kind === 'entrance') addPicture(ctx, spot.image, x(start) + s * ON_WALL, mid + spot.z, s, 0, CROSS_FIT);
      if (kind === 'high') {
        const { z, nz } = faces[spot.wall];
        addPicture(ctx, spot.image, x(start + spot.t), z, 0, nz, HIGH_FIT);
      }
      if (kind === 'fin') {
        // On the side of the fin that faces this slice, halfway out.
        const { face, nz } = faces[spot.wall];
        const n = spot.end ? -s : s;
        const fx = x(spot.end ? u : start) + n * (FIN_T / 2 + 0.04);
        addPicture(ctx, spot.image, fx, face + nz * (FIN_D / 2), n, 0, FIN_FIT);
      }
    }
  });
}

// A door on a wall, at (x, z) in frame coordinates, facing (nx, nz).
// Also records where it is in the world, so walking into it can be detected.
function addDoor(ctx, target, block, x, z, nz, nx = 0, extra = {}) {
  const { frame, shared, readables, labels, section, doors } = ctx;
  const info = { kind: 'door', title: target, section: section?.title, block, ...extra };
  frame.place(new THREE.Mesh(shared.doorVoidGeo, shared.doorVoid), x, 0, z, nx, nz);
  frame.place(new THREE.Mesh(shared.doorFrameGeo, shared.trim), x, 0, z, nx, nz);
  const plaque = labelMesh(shared.doorLabelGeo);
  frame.place(plaque, x, PLAQUE_TOP - PLAQUE_H / 2, z, nx, nz);
  const plaqueText = extra.back ? `← ${target}` : target;
  labels.add(plaque, () => drawSign(plaqueText, {
w: 384, h: 154, maxSize: 60 }));
  // An invisible panel just in front, from the floor to the top of the
  // plaque: aiming anywhere on the door or its plaque names it (no gap).
  const hit = new THREE.Mesh(shared.doorHitGeo, shared.invisible);
  frame.place(hit, x + nx * 0.08, 0, z + nz * 0.08, nx, nz);
  hit.userData.read = info;
  readables.push(hit);
  const pos = frame.toWorld(x, z);
  const normal = frame.toWorld(nx, nz); // rotating a direction works the same
  doors.push({ title: target, back: !!extra.back, block, x: pos.x, z: pos.z, nx: normal.x, nz: normal.z });
}

// What aiming at (and pressing E on) a wing's signs shows: the rotunda sign
// and the wing board give the wing's size, and E lists every subsection.
function wingSignInfo(section, wingIndex, aisles) {
  const { countLine, rows } = sectionSummary(aisles, section.title);
  return {
    kind: 'sign', kicker: `Wing ${wingIndex + 1}`, title: section.title,
    hover: countLine, lines: [countLine, ...rows], wing: wingIndex + 1,
  };
}

// A subsection's sign: its section, and how many rooms it has.
function aisleSignInfo(ctx, aisle) {
  const count = aisleCountLine(aisle);
  return {
    kind: 'sign', kicker: `${ctx.wingIndex + 1}. ${ctx.section.title}`, title: aisle.name,
    hover: count, lines: [count],
  };
}

// A portal back to the rotunda, in the wall whose middle is at (wx, wz),
// facing (nx, nz) (along x or z): a chunky marble arch around a glowing,
// swirling surface, with a plaque above. Walking in works like a door
// (see enteringDoor); main.js sends you to the rotunda instead of loading
// an article.
function addPortal(ctx, wx, wz, nx, nz) {
  const { frame, shared, colliders, readables, labels, doors } = ctx;
  const face = WALL_T / 2; // from the wall's middle to its face
  const [tx, tz] = [Math.abs(nz), Math.abs(nx)]; // along the wall
  // A marble block: `out` from the wall's face (to its middle), `side` along
  // the wall, `depth` out from the wall and `width` along it.
  const block = (out, side, y, depth, width, h, collide) => {
    const [w, d] = nx !== 0 ? [depth, width] : [width, depth];
    frame.box(
      shared.trim, wx + nx * (face + out) + tx * side, y, wz + nz * (face + out) + tz * side,
      w, h, d, collide ? colliders : undefined,
    );
  };
  const post = DOOR_W / 2 + 0.22; // middle of each post
  for (const side of [-post, post]) {
    block(0.2, side, PORTAL_TOP / 2, 0.5, 0.44, PORTAL_TOP + 0.05); // post
    block(0.27, side, 0.2, 0.64, 0.6, 0.4, true); // base (you bump into these)
  }
  block(0.22, 0, PORTAL_H + 0.25, 0.54, DOOR_W + 1.2, 0.5); // top of the arch
  block(0.28, 0, PORTAL_H + 0.25, 0.66, 0.5, 0.74); // keystone

  const [sx, sz] = [wx + nx * ON_WALL, wz + nz * ON_WALL]; // on the wall's face
  frame.place(new THREE.Mesh(shared.portalSwirlGeo, shared.portalSwirl), sx, 0, sz, nx, nz);
  const plaque = labelMesh(shared.portalPlaqueGeo);
  frame.place(plaque, sx, PORTAL_TOP + 0.12 + PORTAL_PLAQUE_H / 2, sz, nx, nz);
  labels.add(plaque, () => drawSign('↩ Rotunda', { w: 384, h: 141, maxSize: 64 }));
  const hit = new THREE.Mesh(shared.portalHitGeo, shared.invisible);
  // In front of the arch, so aiming anywhere at it counts.
  frame.place(hit, sx + nx * 0.75, 0, sz + nz * 0.75, nx, nz);
  hit.userData.read = {
    kind: 'portal', title: 'Rotunda',
    section: ctx.section ? `${(ctx.wingIndex ?? 0) + 1}. ${ctx.section.title}` : null,
  };
  readables.push(hit);

  const pos = frame.toWorld(sx, sz);
  const normal = frame.toWorld(nx, nz);
  doors.push({ title: 'Rotunda', portal: true, x: pos.x, z: pos.z, nx: normal.x, nz: normal.z });
}

// Is the player walking into this door? They must be right at it, within
// its width, and facing it (so brushing past along a wall doesn't count).
function enteringDoor(door, pos, yaw) {
  const dx = pos.x - door.x;
  const dz = pos.z - door.z;
  const ahead = dx * door.nx + dz * door.nz; // distance in front of the door
  const side = Math.abs(dx * -door.nz + dz * door.nx); // distance to one side
  const facing = Math.sin(yaw) * door.nx + Math.cos(yaw) * door.nz; // 1 = facing it
  return ahead < 0.45 && ahead > -0.5 && side < DOOR_W / 2 - 0.1 && facing > 0.5;
}

// ---------------------------------------------------------------------------
// Building one wing's hall.

// A window in a wall (cut with frame.wallWithWindows): a marble frame with a
// cross of bars, the sky outside, and light slanting in onto the floor.
// (wx, wz): the window's middle, in the middle of the wall; (nx, nz): the
// way into the room (along x or z); half, bottom, top: its size.
function buildWindow(ctx, { wx, wz, nx, nz, half, bottom, top }) {
  const { frame, shared } = ctx;
  const [tx, tz] = [Math.abs(nz), Math.abs(nx)]; // along the wall
  // A point `along` the wall from the middle, `out` into the room.
  const at = (along, out) => [wx + tx * along + nx * out, wz + tz * along + nz * out];
  // A marble box `width` along the wall and `depth` out from it.
  const block = (along, out, y, width, h, depth) => {
    const [px, pz] = at(along, out);
    const [w, d] = nx !== 0 ? [depth, width] : [width, depth];
    frame.box(shared.trim, px, y, pz, w, h, d);
  };
  const face = WALL_T / 2;
  const height = top - bottom;
  const across = half * 2;
  // The frame: a deep sill, posts and a top, overlapping the hole's edges a
  // little so no gap shows.
  const sillOut = 0.12; // the sill's middle, out from the wall's middle
  const sillDepth = WALL_T + 0.36;
  const sillH = 0.14;
  const sillY = bottom - 0.06; // its middle
  block(0, sillOut, sillY, across + 0.5, sillH, sillDepth);
  block(0, face + 0.08, top + 0.1, across + 0.5, 0.24, 0.2);
  for (const side of [-1, 1]) block(side * (half + 0.08), face + 0.08, (bottom + top) / 2, 0.2, height, 0.2);
  // The bars, in the middle of the wall.
  block(0, 0, (bottom + top) / 2, 0.1, height, 0.1);
  block(0, 0, bottom + height * 0.6, across, 0.1, 0.1);

  // Light slanting in through the window onto the floor. Seen from the
  // side, the beam fills the whole window: the lowest light lands on the
  // sill, light that just clears the sill's inner edge reaches the floor
  // nearest the wall, and light past the window's top edge lands furthest
  // in.
  const slope = 1.2; // meters forward per meter down
  const corners = (y, out) => [-half, half].map((along) => {
    const [px, pz] = at(along, out);
    return [px, y, pz];
  });
  const sillEdge = sillOut + sillDepth / 2;
  const sillTop = sillY + sillH / 2 + 0.005; // just above, so it doesn't flicker
  const far = top * slope; // where the top edge's light lands
  const near = sillEdge + sillTop * slope;
  const [a, b] = corners(top, 0); // the window's top edge
  const [k, l] = corners(sillTop, 0); // its bottom edge, on the sill
  const [c, d] = corners(sillTop, sillEdge); // the sill's inner edge
  const [e, f] = corners(0.01, far);
  const [g, h] = corners(0.01, near);
  // Bright (v = 1) at the window and sill, faded (v = 0) at the floor.
  const positions = [];
  const uvs = [];
  const tri = (...pts) => {
    for (const [p, u, v] of pts) {
      positions.push(...p);
      uvs.push(u, v);
    }
  };
  const quad = (p1, p2, p3, p4, v1, v2) => {
    tri([p1, 0, v1], [p2, 1, v1], [p3, 0, v2]);
    tri([p2, 1, v1], [p4, 1, v2], [p3, 0, v2]);
  };
  quad(a, b, e, f, 1, 0); // top
  quad(k, l, c, d, 1, 1); // along the sill
  quad(c, d, g, h, 1, 0); // from the sill's edge to the floor
  // The two ends: five-sided, fanned out from the window's top corner.
  for (const [t, kk, cc, gg, ee] of [[a, k, c, g, e], [b, l, d, h, f]]) {
    tri([t, 0.5, 1], [kk, 0.5, 1], [cc, 0.5, 1]);
    tri([t, 0.5, 1], [cc, 0.5, 1], [gg, 0.5, 0]);
    tri([t, 0.5, 1], [gg, 0.5, 0], [ee, 0.5, 0]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  frame.group.add(new THREE.Mesh(geometry, shared.beam));
  const [gx, gz] = at(0, (near + far) / 2);
  const [gw, gd] = [across * 1.3, (far - near) * 1.3]; // along the wall, out from it
  addFloorGlow(ctx, gx, gz, nx !== 0 ? gd : gw, nx !== 0 ? gw : gd);
}

// Windows on both sides of a dead end's portal, in the wall at x = wx from
// z = top to bottom (the room is on side s), each `half` wide around
// `at` from the middle and `windowTop` high.
function portalWallWithWindows(ctx, wx, top, bottom, s, height, at, half, windowTop) {
  const { frame, wallMat, colliders } = ctx;
  const mid = (top + bottom) / 2;
  const windows = [-at, at].map((a) => ({ at: a, half, bottom: WINDOW_BOTTOM, top: windowTop }));
  frame.wallWithWindows(wallMat, wx, mid, 'z', Math.abs(top - bottom) / 2, height, windows, colliders);
  for (const a of [-at, at]) {
    buildWindow(ctx, { wx, wz: mid + a, nx: -s, nz: 0, half, bottom: WINDOW_BOTTOM, top: windowTop });
  }
  addPortal(ctx, wx, mid, -s, 0);
}

// Benches along the central hall's walls (the same bench as in the reading
// rooms), on the long blank stretches between doorways. One per stretch at
// most, alternating sides down the hall, and never two across from each
// other, so there's always at least 3 m to walk past.
// tops, sides: as in buildWingRoom.
function placeHallBenches(ctx, tops, sides, z0, zEnd) {
  const LEN = 2.4; // the bench's length (see buildBench)
  const CLEAR = 0.6; // free wall it needs at each end
  const SIGN_HALF = 2.4; // half the width of a doorway's sign, plus a little
  // Candidate spots: the middle of each blank stretch long enough for a bench.
  const spots = [];
  for (const side of [0, 1]) {
    const mids = sides[side].map((_, m) => (tops[side][m] + tops[side][m + 1]) / 2);
    // From the hall's start (leaving the entrance clear) to its end wall,
    // cut by each doorway and its sign.
    const cuts = [z0 - 1.5, ...mids.flatMap((mid) => [mid + SIGN_HALF, mid - SIGN_HALF]), zEnd + 1];
    for (let i = 0; i < cuts.length; i += 2) {
      const [from, to] = [cuts[i], cuts[i + 1]];
      if (from - to >= LEN + CLEAR * 2) spots.push({ side, z: (from + to) / 2 });
    }
  }
  spots.sort((a, b) => b.z - a.z); // from the entrance toward the window
  const placed = [];
  for (const spot of spots) {
    if (placed.at(-1)?.side === spot.side) continue; // alternate sides
    if (placed.some((p) => Math.abs(p.z - spot.z) < LEN + 1)) continue; // never across
    placed.push(spot);
  }
  // Against the wall: its back edge 10 cm from the wall's face.
  const x = SPINE - WALL_T / 2 - 0.1 - 0.3;
  for (const { side, z } of placed) buildBench(ctx, side === 0 ? -x : x, z);
}

function buildWingRoom(frame, section, wallMat, shared, z0, pool, wingIndex) {
  const ctx = {
    frame, section, wallMat, shared, wingIndex,
    colliders: [], readables: [], labels: new LabelSet(), doors: [],
    surfaces: { floors: [], ceilings: [], holes: [] }, // built with the hallway's
  };
  const { colliders, readables, labels } = ctx;
  const H = WING_H;
  const aisles = planAisles(section, pool);
  // Aisles alternate left and right. Each side stacks its own aisles along
  // the hall, each as wide as it needs (a pillared hall is wider than a
  // room chain), so the two sides don't have to line up.
  const sides = [[], []]; // side 0 = left, 1 = right
  aisles.forEach((a, k) => sides[k % 2].push(a));
  // tops[side][m]: z where that side's aisle m starts; the extra last
  // entry is where the side's aisles end.
  const tops = sides.map((list) => {
    const zs = [z0 - 1];
    for (const a of list) zs.push(zs.at(-1) - (a.width + WALL_T));
    return zs;
  });
  const zEnd = Math.min(z0 - 2 - SLOT, ...tops.map((zs) => zs.at(-1) - 1));
  const height = (a) => (a?.kind === 'hall' ? PILLARED_H : a ? WING_H : 0);

  // Spine floor, ceiling, and its end walls.
  // Skylights down the middle, evenly spaced.
  const count = Math.max(1, Math.round((z0 - zEnd) / SKYLIGHT_GAP));
  const holes = Array.from({ length: count }, (_, i) => (
    { x: 0, z: z0 - ((i + 0.5) * (z0 - zEnd)) / count, w: 1.6, d: 2.4 }
  ));
  addSurfaces(ctx, -SPINE, z0, SPINE, zEnd, holes);
  addSkylights(ctx, holes, H);
  // The wall where the hallway meets the hall (the hallway is a bit wider).
  frame.wall(wallMat, -HALL - WALL_T / 2, z0, -MOUTH, z0, H, colliders);
  frame.wall(wallMat, MOUTH, z0, HALL + WALL_T / 2, z0, H, colliders);
  // The end wall, with a window looking outside.
  const size = { half: WINDOW_HALF, bottom: WINDOW_BOTTOM, top: WINDOW_TOP };
  frame.wallWithWindows(wallMat, 0, zEnd, 'x', SPINE + WALL_T / 2, H, [{ at: 0, ...size }], colliders);
  buildWindow(ctx, { wx: 0, wz: zEnd, nx: 0, nz: 1, ...size });

  for (const side of [0, 1]) {
    const s = side === 0 ? -1 : 1; // -1 = left (-x), +1 = right (+x)

    const list = sides[side];
    const zs = tops[side];

    // Spine side wall before and after this side's aisles (aisles build
    // their own entrance walls).
    frame.wall(wallMat, s * SPINE, z0, s * SPINE, zs[0], H, colliders);
    frame.wall(wallMat, s * SPINE, zs.at(-1), s * SPINE, zEnd, H, colliders);

    // Long walls between aisles (each shared by two neighbors), as long and
    // as tall as the bigger of the two.
    for (let b = 0; b <= list.length; b++) {
      const len = Math.max(list[b - 1]?.length ?? 0, list[b]?.length ?? 0);
      const tall = Math.max(height(list[b - 1]), height(list[b]));
      frame.wall(wallMat, s * SPINE, zs[b], s * (SPINE + len + WALL_T / 2), zs[b], tall, colliders);
    }

    list.forEach((aisle, m) => {
      const build = { hall: buildPillaredHall, cabinet: buildCabinet }[aisle.kind] ?? buildRoomChain;
      build(ctx, aisle, s, zs[m], zs[m + 1]);
    });
  }
  placeHallBenches(ctx, tops, sides, z0, zEnd);

  return {
    colliders, readables, labels, doors: ctx.doors, solids: frame.solids, aisles, surfaces: ctx.surfaces,
  };
}

// ---------------------------------------------------------------------------
// The whole museum.

// A hallway from the rotunda wall (z = -apothem) to the wing, as seen from
// above (the rotunda is at the bottom):
//
//          wing
//     |     ...     |
//     | P         P |   chamber 3
//     |=======▒  ___|   cross wall B, gap on the left  (▒ = directory sign)
//     | P         P |   chamber 2
//     |___  P=======|   cross wall A, gap on the right (P = picture)
//     | P         P |   chamber 1
//     ‾‾‾‾|     |‾‾‾‾   rotunda doorway
//
// The pictures preview the wing: its own pictures first. The sign lists
// the wing's subsections.
function buildHallway(ctx, apothem) {
  const { frame, shared, wallMat, colliders, readables, labels, section, wingIndex, pool } = ctx;
  const z0 = -apothem;
  const zA = z0 - CHAMBER;
  const zB = zA - CHAMBER;
  const zEnd = z0 - CORRIDOR;
  // The ceiling starts inside the rotunda wall, just above the top of its
  // doorway (ROTUNDA_DOOR_TOP), so if the wobble opens a crack at the
  // doorway's top edge, it shows ceiling, not sky. (When the two were level,
  // they flickered against each other.)
  const holes = [(z0 + zA) / 2, (zA + zB) / 2, (zB + zEnd) / 2].map((z) => ({ x: 0, z, w: 1.4, d: 1.4 }));
  const hall = {
    floor: [-HALL, z0, HALL, zEnd],
    ceiling: [-HALL, z0, HALL, zEnd],
  };
  ctx.surfaces.holes.push(...holes);
  addSkylights(ctx, holes, WING_H);
  const xs = buildWingSurfaces(frame, ctx.roomFrame, shared, ctx.surfaces, hall);
  // The rotunda's floor on this side, split where the hallway's floor
  // squares meet it, so their corners match.
  const sideHalf = ctx.sideHalf;
  const edge = [-sideHalf, ...xs.filter((x) => Math.abs(x) < sideHalf - 0.01), sideHalf];
  frame.fan(shared.floor, [[0, 0], ...edge.map((x) => [x, z0])], 0);
  frame.wall(wallMat, -HALL, z0, -HALL, zEnd, WING_H, colliders);
  frame.wall(wallMat, HALL, z0, HALL, zEnd, WING_H, colliders);
  frame.wall(wallMat, -HALL, zA, BAFFLE_END, zA, WING_H, colliders);
  frame.wall(wallMat, -BAFFLE_END, zB, HALL, zB, WING_H, colliders);

  // Preview pictures: the wing's own first, then others from the article.
  const own = section.blocks.flatMap((b) => b.images ?? []);
  const start = (wingIndex * 5) % Math.max(1, pool.length);
  const others = [...pool.slice(start), ...pool.slice(0, start)];
  const preview = [...new Map([...own, ...others].map((img) => [img.file, img])).values()];
  const next = () => preview.shift();
  const hang = (image, x, z, nx, nz, fit) => {
    if (image) addPicture(ctx, image, x, z, nx, nz, fit);
  };
  const wallX = HALL - ON_WALL;
  const solidA = (-HALL + BAFFLE_END) / 2; // middle of cross wall A's solid part
  const solidB = (HALL - BAFFLE_END) / 2;
  // Facing you through the rotunda doorway: the wing's main picture.
  hang(next(), solidA, zA + ON_WALL, 0, 1, CROSS_FIT);
  for (const z of [(z0 + zA) / 2, (zA + zB) / 2, (zB + zEnd) / 2]) {
    hang(next(), -wallX, z, 1, 0, SIDE_FIT);
    hang(next(), wallX, z, -1, 0, SIDE_FIT);
  }
  hang(next(), solidA, zA - ON_WALL, 0, -1, CROSS_FIT); // seen on the way back
  hang(next(), solidB, zB - ON_WALL, 0, -1, CROSS_FIT);

  // The directory: the wing's subsections and their sizes, on cross wall B.
  const summary = sectionSummary(ctx.aisles, section.title);
  const fit = (text) => {
    const lines = wrapText(text, PANEL.font, PANEL.w - PANEL.pad * 2);
    return lines.length > 1 ? `${lines[0].replace(/\s*\S*$/, '')}…` : lines[0] ?? '';
  };
  // One subsection with the wing's own name: just say how big it is.
  let rows = summary.rows.length ? summary.rows.map((row) => fit(`· ${row}`)) : [summary.countLine];
  if (rows.length > DIRECTORY_ROWS) {
    rows = [...rows.slice(0, DIRECTORY_ROWS - 1), `… and ${rows.length - DIRECTORY_ROWS + 1} more`];
  }
  // The title matches the wing's sign in the rotunda: "1. Introduction".
  const layout = directoryLayout(`${wingIndex + 1}. ${section.title}`, rows);
  const scale = PANEL_W / layout.w;
  const sign = labelMesh(new THREE.PlaneGeometry(layout.w * scale, layout.h * scale));
  frame.place(sign, solidB, 1.75, zB + ON_WALL, 0, 1);
  labels.add(sign, () => drawDirectory(layout));
  sign.userData.read = wingSignInfo(section, wingIndex, ctx.aisles);
  readables.push(sign);
}

// options.backTo: title of the previous article, for a door back to it.
// options.backBlock: the paragraph in that article where you took the door
// here (shown when you press E on the back door); options.backLink: that
// door's title, the link to highlight in it.
export function buildMuseum(scene, article, options = {}) {
  const root = new THREE.Group();
  scene.add(root);
  const shared = makeShared();
  const wings = article.sections;
  // Every picture in the article, once each (for filling the walls).
  const pool = [];
  const files = new Set();
  for (const block of wings.flatMap((s) => s.blocks)) {
    for (const image of block.images ?? []) {
      if (!files.has(image.file)) pool.push(image);
      files.add(image.file);
    }
  }

  // The rotunda is a polygon: one side for the entrance, one per wing.
  const sides = Math.max(6, wings.length + 1);
  const half = Math.PI / sides;
  const apothem = Math.max(7, (MOUTH + 1.3) / Math.tan(half)); // center to wall
  const sideHalf = apothem * Math.tan(half); // half the length of one side
  const roomStart = -(apothem + CORRIDOR);

  const staticColliders = [];
  const staticPickables = [];
  const staticLabels = new LabelSet();
  const staticDoors = [];
  const rotundaWall = ps1(new THREE.MeshLambertMaterial({ map: wallTexture(), color: 0xd8c8a8 }));
  const rooms = [];
  const ceilingCorners = []; // the rotunda ceiling's outline

  for (let k = 0; k < sides; k++) {
    // Side 0 is the entrance (south); the rest go clockwise from there, so
    // when you face into the rotunda, wings read left to right.
    const frame = new Frame(root, Math.PI - (k * 2 * Math.PI) / sides);
    const corner = frame.toWorld(sideHalf, -apothem);
    ceilingCorners.push([corner.x, corner.z]);

    const wingIndex = k - 1;
    const section = wings[wingIndex];
    const wallEnd = sideHalf + 0.25;
    if (!section) {
      // (A side with a wing gets its floor from buildHallway.)
      frame.fan(shared.floor, [[0, 0], [-sideHalf, -apothem], [sideHalf, -apothem]], 0);
      frame.wall(rotundaWall, -wallEnd, -apothem, wallEnd, -apothem, ROTUNDA_H, staticColliders);
      staticPickables.push(...frame.solids);
      if (k === 0 && options.backTo) {
        // The entrance wall has a door back to the previous article.
        const ctx = {
          frame, shared, readables: staticPickables, labels: staticLabels, doors: staticDoors,
        };
        addDoor(ctx, options.backTo, options.backBlock ?? null, 0, -apothem + ON_WALL, 1, 0, {
          back: true, here: options.backLink ?? article.title,
        });
      }
      continue;
    }

    // Rotunda wall with a doorway, and the wing's name above it.
    frame.wallWithDoorway(
      rotundaWall, 0, -apothem, 'x', wallEnd, ROTUNDA_H, MOUTH, ROTUNDA_DOOR_TOP, staticColliders,
    );
    // Big and tall, so it reads from across the rotunda. Every side is at
    // least 5.6 m long (to fit its doorway), so this never makes the
    // rotunda bigger; it fills the wall between the doorway and the ceiling.
    const signW = Math.min(sideHalf * 2 - 0.4, ROTUNDA_SIGN_W);
    const sign = labelMesh(new THREE.PlaneGeometry(signW, ROTUNDA_SIGN_H));
    frame.place(sign, 0, (WING_H + ROTUNDA_H) / 2, -apothem + ON_WALL, 0, 1);
    // (A no-break space keeps the number with the first word, so "1." is
    // never left on a line of its own.)
    const signText = `${wingIndex + 1}. ${section.title}`;
    staticLabels.add(sign, () => drawSign(signText, {
      w: 512, h: Math.round((512 * ROTUNDA_SIGN_H) / signW), maxSize: 72,
    }), 40);
    staticPickables.push(sign);

    // The wing itself, hidden until you walk into its hallway.
    const wallMat = shared.wall(wingColor(section, wingIndex, wings.length));
    const roomFrame = new Frame(root, frame.group.rotation.y);
    const room = buildWingRoom(roomFrame, section, wallMat, shared, roomStart, pool, wingIndex);
    roomFrame.group.visible = false;
    rooms.push({ frame, roomFrame, ...room, label: `${wingIndex + 1}. ${section.title}` });
    sign.userData.read = wingSignInfo(section, wingIndex, room.aisles);

    // Hallway out to the wing.
    buildHallway({
      frame, shared, wallMat, section, wingIndex, pool, aisles: room.aisles,
      roomFrame, surfaces: room.surfaces, sideHalf,
      colliders: staticColliders, readables: staticPickables, labels: staticLabels,
    }, apothem);
    staticPickables.push(...frame.solids);
  }

  // The picture at the top of the article stands center stage in the
  // rotunda, on all four sides of a tall display block.
  const lead = wings[0]?.title === 'Introduction'
    ? wings[0].blocks.flatMap((b) => b.images ?? [])[0]
    : null;
  if (lead) {
    const center = new Frame(root, 0);
    center.box(shared.trim, 0, 1.6, 0, 2.2, 3.2, 2.2, staticColliders);
    center.box(shared.trim, 0, 3.26, 0, 2.5, 0.12, 2.5);
    const ctx = {
      frame: center, shared, readables: staticPickables, labels: staticLabels,
      section: { title: article.title },
    };
    for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      addPicture(ctx, lead, nx * 1.14, nz * 1.14, nx, nz, CENTERPIECE_FIT);
    }
    staticPickables.push(...center.solids);
  }

  // The rotunda's ceiling, with a round opening (an oculus) in the middle: a
  // short marble drum above it, and a beam of light down onto the centerpiece.
  {
    const top = new Frame(root, 0);
    // The drum has 64 sides, so it hugs the round opening (a drum with few
    // sides had corners poking out past the edge, showing as a pale polygon).
    // The opening is a touch smaller than the drum, so no gap shows.
    const SIDES = 64;
    top.ringCeiling(shared.ceiling, ceilingCorners, OCULUS_R * Math.cos(Math.PI / SIDES), ROTUNDA_H);
    // It dips 2 cm below the ceiling: enough that no gap shows, too little
    // to see.
    const DIP = 0.02;
    const drum = new THREE.CylinderGeometry(OCULUS_R, OCULUS_R, SHAFT_H + DIP, SIDES, 1, true);
    top.place(new THREE.Mesh(drum, shared.trimInside), 0, ROTUNDA_H + (SHAFT_H + DIP) / 2 - DIP, 0, 0, 1);
    const beam = new THREE.CylinderGeometry(OCULUS_R * 0.92, OCULUS_R * 0.92, ROTUNDA_H, 16, 1, true);
    top.place(new THREE.Mesh(beam, shared.beam), 0, ROTUNDA_H / 2, 0, 0, 1);
    addFloorGlow({ frame: top, shared }, 0, 0, OCULUS_R * 2.6, OCULUS_R * 2.6);
  }

  // The article title hangs high in the middle of the rotunda, above the
  // centerpiece, and turns to face you wherever you stand (see update()).
  const banner = labelMesh(new THREE.PlaneGeometry(6, 1.5));
  banner.position.set(0, BANNER_Y, 0);
  root.add(banner);
  staticLabels.add(banner, () => drawSign(article.title, { w: 512, h: 128, maxSize: 64 }), 60);

  // Lighting: a soft base light. The player also carries a lantern (main.js).
  root.add(new THREE.AmbientLight(0xfff0dc, 2.2));
  root.add(new THREE.HemisphereLight(0xfff6e4, 0x806850, 1.4));
  const chandelier = new THREE.PointLight(0xffd090, 40, apothem * 2.2, 1.2);
  chandelier.position.set(0, ROTUNDA_H - 0.5, 0);
  root.add(chandelier);

  // These arrays are kept up to date as you move between wings.
  const colliders = [...staticColliders];
  const pickables = [...staticPickables];
  let active = null;

  function activate(room) {
    if (room === active) return;
    if (active) {
      active.roomFrame.group.visible = false;
      active.labels.unloadAll();
    }
    active = room;
    room.roomFrame.group.visible = true;
    colliders.length = 0;
    colliders.push(...staticColliders, ...room.colliders);
    pickables.length = 0;
    pickables.push(...staticPickables, ...room.solids, ...room.readables);
  }

  return {
    colliders,
    pickables,
    spawn: { x: 0, z: apothem - 2.5, yaw: 0 },
    fogFar: FOG_FAR,
    viewFar: VIEW_FAR,
    onDoor: null, // set by main.js: called with a door when you walk into it
    // Where you are, for the HUD: "5. Conservation", or null in the rotunda.
    title: article.title,
    section: null,

    // Finds the door to `title` and returns a spot just in front of it,
    // facing away from it. Used when coming back to an article.
    spotBeforeDoor(title) {
      for (const room of rooms) {
        const door = room.doors.find((d) => d.title === title);
        if (door) {
          activate(room);
          return {
            x: door.x + door.nx * 1.6,
            z: door.z + door.nz * 1.6,
            yaw: Math.atan2(-door.nx, -door.nz),
          };
        }
      }
      return null;
    },

    // Where a portal takes you: in the rotunda, in front of the doorway to
    // the wing you were in, facing the middle.
    rotundaSpot() {
      const frame = active?.frame;
      if (!frame) return this.spawn;
      const spot = frame.toWorld(0, -apothem + 2.5);
      const ahead = frame.toWorld(0, 1); // toward the middle
      return { x: spot.x, z: spot.z, yaw: Math.atan2(-ahead.x, -ahead.z) };
    },

    update(playerPos, yaw) {
      shared.portalTex.rotation = -(performance.now() / 1000) * PORTAL_SPIN;
      // The title banner turns (around its vertical axis) to face you.
      banner.rotation.y = Math.atan2(playerPos.x, playerPos.z);
      // Entering a corridor makes that wing the real one.
      for (const room of rooms) {
        const p = room.frame.toLocal(playerPos.x, playerPos.z);
        if (Math.abs(p.x) < HALL && p.z < -apothem + 0.2 && p.z > roomStart) {
          activate(room);
          break;
        }
      }
      const inRotunda = Math.hypot(playerPos.x, playerPos.z) < apothem;
      this.section = inRotunda ? null : active?.label ?? null;
      // Walking into a door?
      if (this.onDoor && yaw !== undefined) {
        for (const door of [...staticDoors, ...(active?.doors ?? [])]) {
          if (enteringDoor(door, playerPos, yaw)) {
            this.onDoor(door);
            break;
          }
        }
      }
      const budget = { left: 4 }; // label images drawn per frame
      staticLabels.update(playerPos, budget);
      active?.labels.update(playerPos, budget);
    },

    dispose() {
      scene.remove(root);
      root.traverse((obj) => {
        obj.geometry?.dispose();
        for (const m of [obj.material ?? []].flat()) {
          m.map?.dispose();
          m.dispose();
        }
      });
      Object.values(shared).forEach((v) => v?.dispose?.());
    },
  };
}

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
// paragraph, connected by doorways. In each room, a stand near the entrance
// shows the paragraph's text, and the doors for that paragraph's links line
// the side walls. Links that sit right next to each other in the text (like
// "squid, cuttlefish and nautilus") become doors side by side.
//
//     spine ─┐  ┌──────────┐  ┌──────────┐
//            │  │ D D    D │  │ D      D │
//            └──┤ [¶]      ├──┤ [¶]      │   ¶ = text stand
//               │   D   D  │  │   D D D  │   D = door
//               └──────────┘  └──────────┘
//
// Wings would overlap each other if they were all real at once. Instead, only
// the wing you're walking into exists. The corridors are long enough that the
// fog hides the switch.
//
// Other aisle layouts (alcoves, pillared halls) are ideas for later; each
// layout only needs its own version of planRoomChain() and buildRoomChain().

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ps1, onWall } from './ps1.js';
import { Frame, WALL_T } from './geometry.js';
import { floorTexture, wallTexture, ceilingTexture, stoneTexture } from './textures.js';
import {
  LabelSet, drawSign, drawPanel, panelSize, wrapText, loadPicture, PANEL, PANEL_LINES,
} from './labels.js';

const ROTUNDA_H = 6; // rotunda ceiling height (m)
const WING_H = 4.5; // wing ceiling height (m)
const MOUTH = 1.5; // half the width of rotunda doorways and corridors
const CORRIDOR = 18; // corridor length; must be longer than the fog distance
const SPINE = 2; // half the width of a wing's central hall
const SLOT = 7.3; // space each aisle takes along the hall (7 m inside)
const OPENING = 1.2; // half the width of doorways between rooms
const LINTEL_Y = 3.0; // height of doorways inside wings
const ON_WALL = WALL_T / 2 + 0.04; // how far wall items sit from a wall's center

// Room chain layout
const MAX_ROOMS = 5; // rooms per aisle before a "(cont.)" aisle starts
const DOORS_PER_ROOM = 12; // a paragraph with more links continues next room
const MAX_CLUSTER = 5; // longest row of side-by-side doors
const DOOR_PITCH = 1.8; // door spacing within a cluster
const CLUSTER_GAP = 2.2; // extra space between clusters
const DOOR_START = 1.0; // empty wall after a room's entrance
const DOOR_END = 1.0; // empty wall before a room's far wall
const MIN_ROOM = 6; // shortest room
const STAND_AT = 2.4; // distance from a room's entrance to its text stand
const IMAGE_SLOT = 2.4; // side-wall space for one picture
const IMAGE_MAX = 2.0; // largest picture size (m), width or height
const IMAGE_Y = 1.8; // height of a picture's center

const PANEL_W = 2.8; // width of a full-width text panel (m)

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

// The text shown on a stand: the start of the paragraph. If it doesn't all
// fit, the last line says so (press E to read the rest).
function standLines(block, part) {
  const lines = wrapText(blockText(block), PANEL.font, PANEL.w - PANEL.pad * 2);
  const start = part * PANEL_LINES;
  if (start >= lines.length) return null;
  const shown = lines.slice(start, start + PANEL_LINES);
  if (start + PANEL_LINES < lines.length) shown[PANEL_LINES - 1] = '… [E] to read more';
  return shown;
}

// Splits a paragraph into rooms: up to DOORS_PER_ROOM doors each.
// Each room puts its door clusters on whichever side wall is less full.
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
  // The paragraph's pictures go in its first room: two on the far wall (one
  // each side of the doorway), any more on the side walls after the doors.
  const images = block.images ?? [];
  return groups.map((group, part) => {
    const walls = [[], []];
    const cursor = [0, 0];
    const addItem = (item, width) => {
      const w = cursor[0] <= cursor[1] ? 0 : 1;
      walls[w].push({ ...item, t: cursor[w] });
      cursor[w] += width + CLUSTER_GAP;
    };
    for (const cluster of group) addItem({ cluster }, cluster.length * DOOR_PITCH);
    const roomImages = part === 0 ? images : [];
    for (const image of roomImages.slice(2)) addItem({ image }, IMAGE_SLOT);
    const used = Math.max(0, ...cursor.map((c) => c - CLUSTER_GAP));
    return {
      block,
      lines: standLines(block, part),
      walls,
      farImages: roomImages.slice(0, 2),
      length: Math.max(MIN_ROOM, DOOR_START + used + DOOR_END),
    };
  });
}

// Groups a section's paragraphs into aisles: one per subsection, split into
// "(cont.)" aisles when they get too long.
function planRoomChains(section) {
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
  for (const g of groups) {
    let aisle = null;
    for (const block of g.blocks) {
      for (const room of paragraphRooms(block)) {
        if (!aisle || aisle.rooms.length >= MAX_ROOMS) {
          aisle = { name: aisle ? `${g.name} (cont.)` : g.name, rooms: [] };
          aisles.push(aisle);
        }
        aisle.rooms.push(room);
      }
    }
  }
  for (const a of aisles) a.length = a.rooms.reduce((sum, r) => sum + r.length, 0);
  return aisles;
}

// ---------------------------------------------------------------------------
// Shared materials and shapes (made once, used by every wing).

function makeShared() {
  const wallTex = wallTexture();
  const frameParts = [
    new THREE.BoxGeometry(0.15, 2.45, 0.12).translate(-0.72, 1.225, 0),
    new THREE.BoxGeometry(0.15, 2.45, 0.12).translate(0.72, 1.225, 0),
    new THREE.BoxGeometry(1.59, 0.15, 0.12).translate(0, 2.375, 0),
  ];
  return {
    floor: ps1(new THREE.MeshLambertMaterial({ map: floorTexture(), side: THREE.DoubleSide })),
    ceiling: ps1(new THREE.MeshLambertMaterial({ map: ceilingTexture(), side: THREE.DoubleSide })),
    stone: ps1(new THREE.MeshLambertMaterial({ map: stoneTexture() })),
    wall: (color) => ps1(new THREE.MeshLambertMaterial({ map: wallTex, color })),
    doorVoid: onWall(ps1(new THREE.MeshBasicMaterial({ color: 0x0a0610 }))),
    pictureFrame: onWall(ps1(new THREE.MeshLambertMaterial({ color: 0x4a3018 }))),
    doorFrameGeo: mergeGeometries(frameParts),
    doorVoidGeo: new THREE.PlaneGeometry(1.3, 2.3).translate(0, 1.15, 0),
    doorLabelGeo: new THREE.PlaneGeometry(1.7, 0.42),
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
// Building one aisle as a room chain.
//
// The aisle runs away from the spine on side s (-1 = left, +1 = right),
// between the lines z = top and z = bottom. "u" = distance from the spine.

function buildRoomChain(ctx, aisle, s, top, bottom) {
  const { frame, shared, wallMat, colliders, readables, labels, section } = ctx;
  const H = WING_H;
  const mid = (top + bottom) / 2;
  const x = (u) => s * (SPINE + u);

  frame.rect(shared.floor, x(0), top, x(aisle.length), bottom, 0);
  frame.rect(shared.ceiling, x(0), top, x(aisle.length), bottom, H, true);

  // Doorway from the spine, with the aisle's name above it.
  doorway(ctx, x(0), top, bottom);
  const sign = labelMesh(new THREE.PlaneGeometry(4.4, 1.1));
  frame.place(sign, s * (SPINE - ON_WALL), (LINTEL_Y + H) / 2, mid, -s, 0);
  labels.add(sign, () => drawSign(aisle.name));
  sign.userData.read = { kind: 'sign', title: aisle.name, section: section.title };
  readables.push(sign);

  let u = 0;
  aisle.rooms.forEach((room, r) => {
    const start = u;
    u += room.length;
    // Wall at the far end of the room: a doorway on, or a dead end.
    if (r < aisle.rooms.length - 1) doorway(ctx, x(u), top, bottom);
    else frame.wall(wallMat, x(u), top, x(u), bottom, H, colliders);

    // The text stand, facing the room's entrance.
    if (room.lines) {
      // The panel is sized to its text and centered near eye level; the
      // stand is just a bit wider and taller than the panel.
      const size = panelSize(room.lines);
      const pw = (PANEL_W * size.w) / PANEL.w;
      const ph = (PANEL_W * size.h) / PANEL.w;
      const panelTop = Math.min(2.2, 1.55 + ph / 2);
      const standH = panelTop + 0.15;
      const standX = x(start + STAND_AT);
      frame.box(shared.stone, standX, standH / 2, mid, 0.25, standH, pw + 0.3, colliders);
      const panel = labelMesh(new THREE.PlaneGeometry(pw, ph));
      frame.place(panel, standX - s * 0.17, panelTop - ph / 2, mid, -s, 0);
      labels.add(panel, () => drawPanel(room.lines));
      panel.userData.read = { kind: 'text', title: aisle.name, section: section.title, block: room.block };
      readables.push(panel);
    }

    // Doors (and extra pictures) on the two side walls.
    const faces = [
      { z: top - ON_WALL, nz: -1 },
      { z: bottom + ON_WALL, nz: 1 },
    ];
    room.walls.forEach((items, w) => {
      const { z, nz } = faces[w];
      for (const { cluster, image, t } of items) {
        if (image) {
          addPicture(ctx, image, x(start + DOOR_START + t + IMAGE_SLOT / 2), z, 0, nz);
          continue;
        }
        cluster.forEach((target, k) => {
          const dx = x(start + DOOR_START + t + k * DOOR_PITCH + DOOR_PITCH / 2);
          addDoor(ctx, target, room.block, dx, z, nz);
        });
      }
    });

    // Pictures on the far wall, either side of the doorway, facing you as
    // you walk in.
    const farX = x(u) - s * ON_WALL;
    room.farImages.forEach((image, i) => {
      const side = i === 0 ? 1 : -1;
      addPicture(ctx, image, farX, mid + side * (OPENING + 1.15), -s, 0);
    });
  });
}

// A framed picture on a wall at (x, z), facing (nx, nz).
function addPicture(ctx, image, x, z, nx, nz) {
  const { frame, shared, readables, labels, section } = ctx;
  const w = image.aspect >= 1 ? IMAGE_MAX : IMAGE_MAX * image.aspect;
  const h = image.aspect >= 1 ? IMAGE_MAX / image.aspect : IMAGE_MAX;
  // A dark frame, always visible (it also stands in while the picture loads).
  const border = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.16, h + 0.16), shared.pictureFrame);
  frame.place(border, x, IMAGE_Y, z, nx, nz);
  const picture = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    onWall(ps1(new THREE.MeshBasicMaterial()), 2),
  );
  frame.place(picture, x + nx * 0.01, IMAGE_Y, z + nz * 0.01, nx, nz);
  labels.add(picture, () => loadPicture(image.src));
  picture.userData.read = { kind: 'image', title: image.caption, section: section.title, image };
  readables.push(picture);
}

// A wall across the aisle at x = wx, with a doorway in the middle.
function doorway(ctx, wx, top, bottom) {
  const { frame, wallMat, colliders } = ctx;
  const mid = (top + bottom) / 2;
  frame.wall(wallMat, wx, top, wx, mid + OPENING, WING_H, colliders);
  frame.wall(wallMat, wx, mid - OPENING, wx, bottom, WING_H, colliders);
  frame.wall(wallMat, wx, mid + OPENING, wx, mid - OPENING, WING_H - LINTEL_Y, null, LINTEL_Y);
}

// A door on a wall, at (x, z) in frame coordinates, facing (nx, nz).
// Also records where it is in the world, so walking into it can be detected.
function addDoor(ctx, target, block, x, z, nz, nx = 0, extra = {}) {
  const { frame, shared, readables, labels, section, doors } = ctx;
  const info = { kind: 'door', title: target, section: section?.title, block, ...extra };
  const opening = new THREE.Mesh(shared.doorVoidGeo, shared.doorVoid);
  frame.place(opening, x, 0, z, nx, nz);
  opening.userData.read = info;
  readables.push(opening);
  frame.place(new THREE.Mesh(shared.doorFrameGeo, shared.stone), x, 0, z, nx, nz);
  const plaque = labelMesh(shared.doorLabelGeo);
  frame.place(plaque, x, 2.75, z, nx, nz);
  const plaqueText = extra.back ? `← ${target}` : target;
  labels.add(plaque, () => drawSign(plaqueText, { w: 192, h: 48, maxSize: 20 }));
  plaque.userData.read = info;
  readables.push(plaque);
  const pos = frame.toWorld(x, z);
  const normal = frame.toWorld(nx, nz); // rotating a direction works the same
  doors.push({ title: target, back: !!extra.back, x: pos.x, z: pos.z, nx: normal.x, nz: normal.z });
}

// Is the player walking into this door? They must be right at it, within
// its width, and facing it (so brushing past along a wall doesn't count).
function enteringDoor(door, pos, yaw) {
  const dx = pos.x - door.x;
  const dz = pos.z - door.z;
  const ahead = dx * door.nx + dz * door.nz; // distance in front of the door
  const side = Math.abs(dx * -door.nz + dz * door.nx); // distance to one side
  const facing = Math.sin(yaw) * door.nx + Math.cos(yaw) * door.nz; // 1 = facing it
  return ahead < 0.45 && ahead > -0.5 && side < 0.6 && facing > 0.5;
}

// ---------------------------------------------------------------------------
// Building one wing's hall.

function buildWingRoom(frame, section, wallMat, shared, z0) {
  const ctx = {
    frame, section, wallMat, shared,
    colliders: [], readables: [], labels: new LabelSet(), doors: [],
  };
  const { colliders, readables, labels } = ctx;
  const H = WING_H;
  const aisles = planRoomChains(section);
  const slots = Math.max(1, Math.ceil(aisles.length / 2));
  const zEnd = z0 - 2 - slots * SLOT;
  const slotTop = (m) => z0 - 1 - m * SLOT; // z where slot m starts
  // aisleAt[side][slot] -> aisle (side 0 = left, 1 = right)
  const aisleAt = [[], []];
  aisles.forEach((a, k) => {
    aisleAt[k % 2][Math.floor(k / 2)] = a;
  });

  // Spine floor, ceiling, and its end walls.
  frame.rect(shared.floor, -SPINE, z0, SPINE, zEnd, 0);
  frame.rect(shared.ceiling, -SPINE, z0, SPINE, zEnd, H, true);
  frame.wall(wallMat, -SPINE - WALL_T / 2, z0, -MOUTH, z0, H, colliders);
  frame.wall(wallMat, MOUTH, z0, SPINE + WALL_T / 2, z0, H, colliders);
  frame.wall(wallMat, -SPINE - WALL_T / 2, zEnd, SPINE + WALL_T / 2, zEnd, H, colliders);

  // Section title on the far end wall, facing you as you walk in.
  const endSign = labelMesh(new THREE.PlaneGeometry(3.6, 0.9));
  frame.place(endSign, 0, 2.4, zEnd + ON_WALL, 0, 1);
  labels.add(endSign, () => drawSign(section.title));
  endSign.userData.read = { kind: 'sign', title: section.title };
  readables.push(endSign);

  for (const side of [0, 1]) {
    const s = side === 0 ? -1 : 1; // -1 = left (-x), +1 = right (+x)

    // Spine side wall where there's no aisle (aisles build their own).
    frame.wall(wallMat, s * SPINE, z0, s * SPINE, slotTop(0), H, colliders);
    frame.wall(wallMat, s * SPINE, slotTop(slots), s * SPINE, zEnd, H, colliders);
    for (let m = 0; m < slots; m++) {
      if (!aisleAt[side][m]) {
        frame.wall(wallMat, s * SPINE, slotTop(m), s * SPINE, slotTop(m + 1), H, colliders);
      }
    }

    // Long walls between aisles (each shared by two neighbors).
    for (let b = 0; b <= slots; b++) {
      const len = Math.max(aisleAt[side][b - 1]?.length ?? 0, aisleAt[side][b]?.length ?? 0);
      if (!len) continue;
      frame.wall(wallMat, s * SPINE, slotTop(b), s * (SPINE + len + WALL_T / 2), slotTop(b), H, colliders);
    }

    for (let m = 0; m < slots; m++) {
      const aisle = aisleAt[side][m];
      if (aisle) buildRoomChain(ctx, aisle, s, slotTop(m), slotTop(m + 1));
    }
  }

  return { colliders, readables, labels, doors: ctx.doors, solids: frame.solids };
}

// ---------------------------------------------------------------------------
// The whole museum.

// options.backTo: title of the previous article, for a door back to it.
export function buildMuseum(scene, article, options = {}) {
  const root = new THREE.Group();
  scene.add(root);
  const shared = makeShared();
  const wings = article.sections;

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

  for (let k = 0; k < sides; k++) {
    // Side 0 is the entrance (south); the rest go clockwise from there, so
    // when you face into the rotunda, wings read left to right.
    const frame = new Frame(root, Math.PI - (k * 2 * Math.PI) / sides);
    frame.triangle(shared.floor, [[0, 0], [-sideHalf, -apothem], [sideHalf, -apothem]], 0);
    frame.triangle(shared.ceiling, [[0, 0], [-sideHalf, -apothem], [sideHalf, -apothem]], ROTUNDA_H);

    const wingIndex = k - 1;
    const section = wings[wingIndex];
    const wallEnd = sideHalf + 0.25;
    if (!section) {
      frame.wall(rotundaWall, -wallEnd, -apothem, wallEnd, -apothem, ROTUNDA_H, staticColliders);
      staticPickables.push(...frame.solids);
      if (k === 0 && options.backTo) {
        // The entrance wall has a door back to the previous article.
        const ctx = {
          frame, shared, readables: staticPickables, labels: staticLabels, doors: staticDoors,
        };
        addDoor(ctx, options.backTo, null, 0, -apothem + ON_WALL, 1, 0, { back: true });
      }
      continue;
    }

    // Rotunda wall with a doorway, and the wing's name above it.
    frame.wall(rotundaWall, -wallEnd, -apothem, -MOUTH, -apothem, ROTUNDA_H, staticColliders);
    frame.wall(rotundaWall, MOUTH, -apothem, wallEnd, -apothem, ROTUNDA_H, staticColliders);
    frame.wall(rotundaWall, -MOUTH, -apothem, MOUTH, -apothem, ROTUNDA_H - WING_H, null, WING_H);
    const signW = Math.min(sideHalf * 2 - 0.6, 4.6);
    const sign = labelMesh(new THREE.PlaneGeometry(signW, signW / 4));
    frame.place(sign, 0, (WING_H + ROTUNDA_H) / 2, -apothem + ON_WALL, 0, 1);
    const signText = `${wingIndex + 1}. ${section.title}`;
    staticLabels.add(sign, () => drawSign(signText), 40);
    sign.userData.read = { kind: 'sign', title: section.title, wing: wingIndex + 1 };
    staticPickables.push(sign);

    // Corridor out to the wing.
    const wallMat = shared.wall(wingColor(section, wingIndex, wings.length));
    frame.rect(shared.floor, -MOUTH, -apothem, MOUTH, roomStart, 0);
    frame.rect(shared.ceiling, -MOUTH, -apothem, MOUTH, roomStart, WING_H, true);
    frame.wall(wallMat, -MOUTH, -apothem, -MOUTH, roomStart, WING_H, staticColliders);
    frame.wall(wallMat, MOUTH, -apothem, MOUTH, roomStart, WING_H, staticColliders);
    staticPickables.push(...frame.solids);

    // The wing itself, hidden until you walk into its corridor.
    const roomFrame = new Frame(root, frame.group.rotation.y);
    const room = buildWingRoom(roomFrame, section, wallMat, shared, roomStart);
    roomFrame.group.visible = false;
    rooms.push({ frame, roomFrame, ...room });
  }

  // The article title hangs in the middle of the rotunda (both sides).
  for (const facing of [1, -1]) {
    const banner = labelMesh(new THREE.PlaneGeometry(6, 1.5));
    banner.position.set(0, 4.2, facing * 0.02);
    banner.rotation.y = facing > 0 ? 0 : Math.PI;
    root.add(banner);
    staticLabels.add(
      banner,
      () => drawSign(article.title, { w: 512, h: 128, maxSize: 64 }),
      60,
    );
  }

  // Lighting: a soft base light. The player also carries a lantern (main.js).
  root.add(new THREE.AmbientLight(0x8a80a0, 1.6));
  root.add(new THREE.HemisphereLight(0xfff0d0, 0x403038, 1.2));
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
    fogFar: CORRIDOR - 1,
    onDoor: null, // set by main.js: called with a door when you walk into it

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

    update(playerPos, yaw) {
      // Entering a corridor makes that wing the real one.
      for (const room of rooms) {
        const p = room.frame.toLocal(playerPos.x, playerPos.z);
        if (Math.abs(p.x) < MOUTH && p.z < -apothem + 0.2 && p.z > roomStart) {
          activate(room);
          break;
        }
      }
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
        obj.material?.map?.dispose();
        obj.material?.dispose?.();
      });
      Object.values(shared).forEach((v) => v?.dispose?.());
    },
  };
}

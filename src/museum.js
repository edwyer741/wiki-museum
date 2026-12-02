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
// Each wing = a corridor + a central hall (the "spine") with side aisles:
//
//     corridor ──► [ spine ]──┬── aisle: subsection 1 (left)
//                             ├── aisle: subsection 2 (right)
//                             ├── aisle: subsection 3 (left) ...
//
// Inside an aisle, each paragraph is shown as text panels on a wall, followed
// by the doors for the links in that paragraph. So a door is always next to
// the text it comes from.
//
// Wings would overlap each other if they were all real at once. Instead, only
// the wing you're walking into exists. The corridors are long enough that the
// fog hides the switch.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ps1 } from './ps1.js';
import { Frame, WALL_T } from './geometry.js';
import { floorTexture, wallTexture, ceilingTexture, stoneTexture } from './textures.js';
import { LabelSet, drawSign, drawPanel, wrapText, PANEL, PANEL_LINES } from './labels.js';

const ROTUNDA_H = 6; // rotunda ceiling height (m)
const WING_H = 4.5; // wing ceiling height (m)
const MOUTH = 1.5; // half the width of doorways and corridors
const CORRIDOR = 18; // corridor length; must be longer than the fog distance
const SPINE = 2; // half the width of a wing's central hall
const SLOT = 5.6; // space each aisle takes along the hall
const LINTEL_Y = 3.0; // height of aisle entrances
const MARGIN = 0.6; // empty space at both ends of an aisle wall
const MAX_WALL = 26; // longest an aisle wall gets before a "(cont.)" aisle
const PANEL_W = 2.8;
const PANEL_H = (PANEL_W * PANEL.h) / PANEL.w;
const PANEL_STEP = 3.2; // wall space per text panel
const DOOR_STEP = 2.0; // wall space per door
const DOORS_PER_PIECE = 10; // long link lists are split across both walls

// ---------------------------------------------------------------------------
// Planning: decide what goes in which aisle, before building anything.

function blockText(block) {
  return block.segments
    .map((s) => s.text)
    .join('')
    .replace(/ *\n */g, '\n')
    .replace(/\n+/g, '\n')
    .trim();
}

// Splits a paragraph into "pieces": its text panels plus up to
// DOORS_PER_PIECE doors, then more pieces with the rest of its doors.
function blockPieces(block) {
  const lines = wrapText(blockText(block), PANEL.font, PANEL.w - PANEL.pad * 2);
  const panels = [];
  for (let i = 0; i < lines.length; i += PANEL_LINES) {
    panels.push(lines.slice(i, i + PANEL_LINES));
  }
  const pieces = [{ block, panels, doors: block.links.slice(0, DOORS_PER_PIECE) }];
  for (let i = DOORS_PER_PIECE; i < block.links.length; i += DOORS_PER_PIECE) {
    pieces.push({ block, panels: [], doors: block.links.slice(i, i + DOORS_PER_PIECE) });
  }
  return pieces;
}

const pieceWidth = (p) => p.panels.length * PANEL_STEP + p.doors.length * DOOR_STEP;

// Groups a section's paragraphs into aisles: one per subsection, split into
// "(cont.)" aisles when they get too long. Each aisle has two walls; every
// piece goes on whichever wall is less full, so reading order runs down the
// aisle, alternating sides.
function planAisles(section) {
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
      for (const piece of blockPieces(block)) {
        const width = pieceWidth(piece);
        const full = aisle && aisle.count > 0 && Math.min(...aisle.cursor) + width > MAX_WALL;
        if (!aisle || full) {
          aisle = {
            name: aisle ? `${g.name} (cont.)` : g.name,
            walls: [[], []],
            cursor: [0, 0],
            count: 0,
          };
          aisles.push(aisle);
        }
        const w = aisle.cursor[0] <= aisle.cursor[1] ? 0 : 1;
        aisle.walls[w].push({ piece, t: aisle.cursor[w] });
        aisle.cursor[w] += width;
        aisle.count++;
      }
    }
  }
  for (const a of aisles) a.length = Math.max(6, MARGIN * 2 + Math.max(...a.cursor));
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
    doorVoid: ps1(new THREE.MeshBasicMaterial({ color: 0x0a0610 })),
    doorFrameGeo: mergeGeometries(frameParts),
    doorVoidGeo: new THREE.PlaneGeometry(1.3, 2.3).translate(0, 1.15, 0),
    doorLabelGeo: new THREE.PlaneGeometry(1.8, 0.45),
    panelGeo: new THREE.PlaneGeometry(PANEL_W, PANEL_H),
  };
}

// A flat mesh with its own material, whose image is drawn later (lazily).
function labelMesh(geometry) {
  return new THREE.Mesh(geometry, ps1(new THREE.MeshBasicMaterial()));
}

function wingColor(section, i, count) {
  if (section.seeAlso) return new THREE.Color(0xe0c070); // gold
  if (i === 0 && section.title === 'Introduction') return new THREE.Color(0xe8e0d0);
  return new THREE.Color().setHSL((i / Math.max(1, count)) * 0.85, 0.4, 0.66);
}

// ---------------------------------------------------------------------------
// Building one wing's hall and aisles.

function buildWingRoom(frame, section, wallMat, shared, z0) {
  const colliders = [];
  const readables = [];
  const labels = new LabelSet();
  const H = WING_H;
  const aisles = planAisles(section);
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
  frame.place(endSign, 0, 2.4, zEnd + WALL_T / 2 + 0.02, 0, 1);
  labels.add(endSign, () => drawSign(section.title));
  endSign.userData.read = { kind: 'sign', title: section.title };
  readables.push(endSign);

  for (const side of [0, 1]) {
    const s = side === 0 ? -1 : 1; // -1 = left (-x), +1 = right (+x)

    // Spine side wall: solid wherever there's no aisle.
    frame.wall(wallMat, s * SPINE, z0, s * SPINE, slotTop(0), H, colliders);
    frame.wall(wallMat, s * SPINE, slotTop(slots), s * SPINE, zEnd, H, colliders);
    for (let m = 0; m < slots; m++) {
      if (!aisleAt[side][m]) {
        frame.wall(wallMat, s * SPINE, slotTop(m), s * SPINE, slotTop(m + 1), H, colliders);
      }
    }

    // Walls between aisles (each shared by two neighbors).
    for (let b = 0; b <= slots; b++) {
      const len = Math.max(aisleAt[side][b - 1]?.length ?? 0, aisleAt[side][b]?.length ?? 0);
      if (!len) continue;
      frame.wall(wallMat, s * SPINE, slotTop(b), s * (SPINE + len + WALL_T / 2), slotTop(b), H, colliders);
    }

    for (let m = 0; m < slots; m++) {
      const aisle = aisleAt[side][m];
      if (!aisle) continue;
      const top = slotTop(m);
      const bottom = slotTop(m + 1);
      const far = s * (SPINE + aisle.length);

      frame.rect(shared.floor, s * SPINE, top, far, bottom, 0);
      frame.rect(shared.ceiling, s * SPINE, top, far, bottom, H, true);
      frame.wall(wallMat, far, top, far, bottom, H, colliders);
      // Lintel above the aisle entrance, with the aisle's name on it.
      frame.wall(wallMat, s * SPINE, top, s * SPINE, bottom, H - LINTEL_Y, null, LINTEL_Y);
      const sign = labelMesh(new THREE.PlaneGeometry(SLOT - 1, 1.15));
      frame.place(sign, s * (SPINE - WALL_T / 2 - 0.02), (LINTEL_Y + H) / 2, (top + bottom) / 2, -s, 0);
      labels.add(sign, () => drawSign(aisle.name));
      sign.userData.read = { kind: 'sign', title: aisle.name, section: section.title };
      readables.push(sign);

      // Panels and doors on the two aisle walls.
      const faces = [
        { z: top - WALL_T / 2 - 0.02, nz: -1 }, // wall nearer the rotunda
        { z: bottom + WALL_T / 2 + 0.02, nz: 1 }, // wall farther away
      ];
      aisle.walls.forEach((items, w) => {
        const { z, nz } = faces[w];
        const along = (t) => s * (SPINE + WALL_T / 2 + MARGIN + t);
        for (const { piece, t } of items) {
          let cursor = t;
          for (const lines of piece.panels) {
            const panel = labelMesh(shared.panelGeo);
            frame.place(panel, along(cursor + PANEL_STEP / 2), 1.75, z, 0, nz);
            labels.add(panel, () => drawPanel(lines));
            panel.userData.read = { kind: 'text', title: aisle.name, section: section.title, block: piece.block };
            readables.push(panel);
            cursor += PANEL_STEP;
          }
          for (const target of piece.doors) {
            const x = along(cursor + DOOR_STEP / 2);
            const doorway = new THREE.Mesh(shared.doorVoidGeo, shared.doorVoid);
            frame.place(doorway, x, 0, z, 0, nz);
            frame.place(new THREE.Mesh(shared.doorFrameGeo, shared.stone), x, 0, z, 0, nz);
            const label = labelMesh(shared.doorLabelGeo);
            frame.place(label, x, 2.75, z, 0, nz);
            labels.add(label, () => drawSign(target, { w: 192, h: 48, maxSize: 20 }), 12);
            doorway.userData.read = { kind: 'door', title: target, section: section.title, block: piece.block };
            readables.push(doorway);
            cursor += DOOR_STEP;
          }
        }
      });
    }
  }

  return { colliders, readables, labels };
}

// ---------------------------------------------------------------------------
// The whole museum.

export function buildMuseum(scene, article) {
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
  const staticReadables = [];
  const staticLabels = new LabelSet();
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
      continue;
    }

    // Rotunda wall with a doorway, and the wing's name above it.
    frame.wall(rotundaWall, -wallEnd, -apothem, -MOUTH, -apothem, ROTUNDA_H, staticColliders);
    frame.wall(rotundaWall, MOUTH, -apothem, wallEnd, -apothem, ROTUNDA_H, staticColliders);
    frame.wall(rotundaWall, -MOUTH, -apothem, MOUTH, -apothem, ROTUNDA_H - WING_H, null, WING_H);
    const signW = Math.min(sideHalf * 2 - 0.6, 4.6);
    const sign = labelMesh(new THREE.PlaneGeometry(signW, signW / 4));
    frame.place(sign, 0, (WING_H + ROTUNDA_H) / 2, -apothem + WALL_T / 2 + 0.02, 0, 1);
    const signText = `${wingIndex + 1}. ${section.title}`;
    staticLabels.add(sign, () => drawSign(signText), 40);
    sign.userData.read = { kind: 'sign', title: section.title, wing: wingIndex + 1 };
    staticReadables.push(sign);

    // Corridor out to the wing.
    const wallMat = shared.wall(wingColor(section, wingIndex, wings.length));
    frame.rect(shared.floor, -MOUTH, -apothem, MOUTH, roomStart, 0);
    frame.rect(shared.ceiling, -MOUTH, -apothem, MOUTH, roomStart, WING_H, true);
    frame.wall(wallMat, -MOUTH, -apothem, -MOUTH, roomStart, WING_H, staticColliders);
    frame.wall(wallMat, MOUTH, -apothem, MOUTH, roomStart, WING_H, staticColliders);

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
  const readables = [...staticReadables];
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
    readables.length = 0;
    readables.push(...staticReadables, ...room.readables);
  }

  return {
    colliders,
    readables,
    spawn: { x: 0, z: apothem - 2, yaw: 0 },
    fogFar: CORRIDOR - 1,

    update(playerPos) {
      // Entering a corridor makes that wing the real one.
      for (const room of rooms) {
        const p = room.frame.toLocal(playerPos.x, playerPos.z);
        if (Math.abs(p.x) < MOUTH && p.z < -apothem + 0.2 && p.z > roomStart) {
          activate(room);
          break;
        }
      }
      staticLabels.update(playerPos);
      active?.labels.update(playerPos);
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

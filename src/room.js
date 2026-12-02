// Builds the Milestone 1 test museum: one gallery hall and a winding side
// corridor. Later, this layout will be generated from a real Wikipedia article.
//
// Map (seen from above; x goes right, z goes down):
//
//   z=-10  +-----------+
//          |  [TITLE]  |---------------+
//          |           |   corridor    |
//          |  gallery  |------------+  |
//          |           |            |  |
//   z=10   +-----------+            +--+  <- dead end with a sign
//        x=-6         x=6         x=11 x=14

import * as THREE from 'three';
import { ps1 } from './ps1.js';
import {
  floorTexture,
  wallTexture,
  ceilingTexture,
  stoneTexture,
  plaqueTexture,
} from './textures.js';

const HEIGHT = 4.5; // ceiling height, in meters
const WALL_THICKNESS = 0.2;
const TILE = 2; // how many meters one texture repeat covers

// Things the player can't walk through, stored as rectangles seen from above.
const colliders = [];

function addCollider(minX, maxX, minZ, maxZ) {
  colliders.push({ minX, maxX, minZ, maxZ });
}

// Stretches a box's texture coordinates so the texture repeats every TILE
// meters instead of stretching across the whole face.
function tileUVs(geometry, w, h, d) {
  const uv = geometry.attributes.uv;
  const index = geometry.index.array;
  // Box faces in order: +x, -x, +y, -y, +z, -z. Each face's real size:
  const faceSizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  geometry.groups.forEach((group, face) => {
    const [su, sv] = faceSizes[face];
    const seen = new Set();
    for (let i = group.start; i < group.start + group.count; i++) {
      const v = index[i];
      if (seen.has(v)) continue;
      seen.add(v);
      uv.setXY(v, (uv.getX(v) * su) / TILE, (uv.getY(v) * sv) / TILE);
    }
  });
}

// A solid box: used for walls, pillars and pedestals.
// Extra "segments" add more corners, which makes the PS1 wobble visible.
function box(scene, material, x, y, z, w, h, d, solid = true) {
  const segs = (size) => Math.max(1, Math.round(size / 2));
  const geometry = new THREE.BoxGeometry(w, h, d, segs(w), segs(h), segs(d));
  tileUVs(geometry, w, h, d);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  if (solid) addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
  return mesh;
}

// A wall from point (x1, z1) to (x2, z2). Walls must be straight along x or z.
function wall(scene, material, x1, z1, x2, z2) {
  const w = Math.abs(x2 - x1) || WALL_THICKNESS;
  const d = Math.abs(z2 - z1) || WALL_THICKNESS;
  box(scene, material, (x1 + x2) / 2, HEIGHT / 2, (z1 + z2) / 2, w, HEIGHT, d);
}

// A sign hung on a wall. "facing" is the direction the sign's front points.
function plaque(scene, title, lines, x, y, z, facing) {
  const material = ps1(
    new THREE.MeshBasicMaterial({ map: plaqueTexture(title, lines) }),
  );
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = Math.atan2(facing.x, facing.z);
  scene.add(mesh);
}

export function buildRoom(scene) {
  colliders.length = 0;

  const wallMat = ps1(new THREE.MeshLambertMaterial({ map: wallTexture() }));
  const stoneMat = ps1(new THREE.MeshLambertMaterial({ map: stoneTexture() }));

  // Floor and ceiling: one big flat slab each, covering the whole map.
  const floorTex = floorTexture();
  floorTex.repeat.set(20 / TILE, 20 / TILE);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20, 10, 10),
    ps1(new THREE.MeshLambertMaterial({ map: floorTex })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(4, 0, 0);
  scene.add(floor);

  const ceilTex = ceilingTexture();
  ceilTex.repeat.set(20 / TILE, 20 / TILE);
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20, 10, 10),
    ps1(new THREE.MeshLambertMaterial({ map: ceilTex })),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(4, HEIGHT, 0);
  scene.add(ceiling);

  // --- Gallery hall walls ---
  wall(scene, wallMat, -6, -10, -6, 10); // west
  wall(scene, wallMat, -6, 10, 6, 10); // south
  wall(scene, wallMat, -6, -10, 6, -10); // north
  wall(scene, wallMat, 6, -10, 6, -1.5); // east (north part)
  wall(scene, wallMat, 6, 1.5, 6, 10); // east (south part); gap = doorway

  // --- Side corridor: heads east, then turns south to a dead end ---
  wall(scene, wallMat, 6, -1.5, 14, -1.5);
  wall(scene, wallMat, 6, 1.5, 11, 1.5);
  wall(scene, wallMat, 14, -1.5, 14, 10);
  wall(scene, wallMat, 11, 1.5, 11, 10);
  wall(scene, wallMat, 11, 10, 14, 10);

  // Pillars along both sides of the hall.
  for (const z of [-6, 0, 6]) {
    box(scene, stoneMat, -4, HEIGHT / 2, z, 0.8, HEIGHT, 0.8);
    box(scene, stoneMat, 4, HEIGHT / 2, z, 0.8, HEIGHT, 0.8);
  }

  // Exhibits: spinning low-poly shapes on pedestals.
  const exhibits = [];
  const shapes = [
    [new THREE.IcosahedronGeometry(0.5, 0), 0x40a0e0, -1.8],
    [new THREE.OctahedronGeometry(0.55, 0), 0xe0c040, 1.8],
    [new THREE.TetrahedronGeometry(0.6, 0), 0x60d070, -6.5],
  ];
  for (const [geometry, color, z] of shapes) {
    box(scene, stoneMat, 0, 0.5, z, 1, 1, 1);
    const mesh = new THREE.Mesh(
      geometry,
      ps1(new THREE.MeshLambertMaterial({ color, flatShading: true })),
    );
    mesh.position.set(0, 1.6, z);
    scene.add(mesh);
    exhibits.push(mesh);
  }

  // Signs: the first test of readable wall text.
  plaque(scene, 'WIKI MUSEUM', ['Milestone 1', 'A walkable room'],
    0, 2.6, -9.85, { x: 0, z: 1 });
  plaque(scene, 'EAST WING', ['Coming soon:', 'link doors'],
    5.85, 2.6, 4, { x: -1, z: 0 });
  plaque(scene, 'DEAD END', ['Doors to other', 'articles go here'],
    12.5, 2.6, 9.85, { x: 0, z: -1 });

  // Lights: a dim base light, plus a few warm lamps.
  scene.add(new THREE.AmbientLight(0x605070, 1.2));
  const lampMat = ps1(new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
  for (const [x, z] of [[0, -6], [0, 4], [12.5, 0], [12.5, 7]]) {
    const light = new THREE.PointLight(0xffc080, 18, 12, 1.5);
    light.position.set(x, HEIGHT - 0.6, z);
    scene.add(light);
    box(scene, lampMat, x, HEIGHT - 0.1, z, 0.6, 0.15, 0.6, false);
  }

  return {
    colliders,
    spawn: { x: 0, z: 8, yaw: 0 }, // start near the south wall, facing north
    update(time) {
      exhibits.forEach((m, i) => {
        m.rotation.y = time * 0.6 + i;
        m.position.y = 1.6 + Math.sin(time * 1.5 + i) * 0.08;
      });
    },
  };
}

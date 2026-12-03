// Building blocks for museum geometry: walls, floors and wall-mounted items.
//
// Each wing of the museum is built in its own "frame": a rotated coordinate
// system where the wing always points the same way (toward -z). The frame
// then turns the whole wing to face its direction around the rotunda.
// This keeps the layout code simple: wings are always built "pointing north".

import * as THREE from 'three';

export const TILE = 2; // meters covered by one texture repeat
export const WALL_T = 0.3; // wall thickness

// Sets a box's texture coordinates from where each corner is (not from the
// box's own corner), so textures repeat every TILE meters and line up
// across neighboring boxes, such as a wall and the piece above a doorway.
// (x, y, z): the box's center.
function tileBoxUVs(geometry, x, y, z) {
  const uv = geometry.attributes.uv;
  const pos = geometry.attributes.position;
  const index = geometry.index.array;
  // Box faces in order: +x, -x, +y, -y, +z, -z. Which two axes each uses:
  const axes = [['z', 'y'], ['z', 'y'], ['x', 'z'], ['x', 'z'], ['x', 'y'], ['x', 'y']];
  const center = { x, y, z };
  const get = { x: (v) => pos.getX(v), y: (v) => pos.getY(v), z: (v) => pos.getZ(v) };
  geometry.groups.forEach((group, face) => {
    const [a, b] = axes[face];
    for (let i = group.start; i < group.start + group.count; i++) {
      const v = index[i];
      uv.setXY(v, (get[a](v) + center[a]) / TILE, (get[b](v) + center[b]) / TILE);
    }
  });
}

// A collision line segment in world space. r = how thick it is.
function segment(a, b, r) {
  return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r };
}

// Grid lines for a floor or ceiling: every value in `cuts` (edges that must
// fall on a line), sorted, with more lines in between so no square of the
// grid is bigger than about 2 m (so the PS1 wobble stays small).
export function gridLines(cuts) {
  const sorted = [...new Set(cuts.map((v) => +v.toFixed(4)))].sort((p, q) => p - q);
  const out = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const [a, b] = [sorted[i - 1], sorted[i]];
    const n = Math.max(1, Math.round((b - a) / 2));
    for (let k = 1; k <= n; k++) out.push(a + ((b - a) * k) / n);
  }
  return out;
}

// Whether (x, z) is inside one of the rectangles { x, z, w, d }.
export function inHoles(holes, x, z) {
  return holes.some((h) => Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2);
}

// Walls reach this far below the floor and above the ceiling. The PS1 wobble
// moves corners slightly, which can open tiny cracks where a wall meets the
// floor; with this overlap, a crack shows more wall instead of empty space.
const OVERLAP = 0.25;

export class Frame {
  constructor(parent, angle) {
    this.solids = []; // walls and other things that block your view
    this.group = new THREE.Group();
    this.group.rotation.y = angle;
    parent.add(this.group);
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
  }

  // Converts frame coordinates to world coordinates, and back.
  toWorld(x, z) {
    return { x: x * this.cos + z * this.sin, z: -x * this.sin + z * this.cos };
  }

  toLocal(x, z) {
    return { x: x * this.cos - z * this.sin, z: x * this.sin + z * this.cos };
  }

  // A solid box. Adds collision to "colliders" if given.
  box(material, x, y, z, w, h, d, colliders) {
    const segs = (size) => Math.max(1, Math.round(size / 2)); // for PS1 wobble
    const geometry = new THREE.BoxGeometry(w, h, d, segs(w), segs(h), segs(d));
    tileBoxUVs(geometry, x, y, z);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    this.solids.push(mesh);
    if (colliders) {
      const hw = w / 2;
      const hd = d / 2;
      if (Math.min(w, d) <= 0.6) {
        // Thin wall: one line down its middle.
        const [a, b] =
          w >= d ? [[x - hw, z], [x + hw, z]] : [[x, z - hd], [x, z + hd]];
        colliders.push(
          segment(this.toWorld(...a), this.toWorld(...b), Math.min(hw, hd)),
        );
      } else {
        // Chunky box: its four edges.
        const c = [[x - hw, z - hd], [x + hw, z - hd], [x + hw, z + hd], [x - hw, z + hd]]
          .map((p) => this.toWorld(...p));
        for (let i = 0; i < 4; i++) colliders.push(segment(c[i], c[(i + 1) % 4], 0));
      }
    }
    return mesh;
  }

  // A wall along a straight line from (x1, z1) to (x2, z2).
  // The line must run along x or along z. The wall is centered on the line.
  wall(material, x1, z1, x2, z2, height, colliders, y0 = 0) {
    const w = Math.abs(x2 - x1) || WALL_T;
    const d = Math.abs(z2 - z1) || WALL_T;
    if (w < 0.01 || d < 0.01 || height < 0.01) return null;
    const bottom = y0 === 0 ? -OVERLAP : y0; // only floor-standing walls dip under
    const top = y0 + height + OVERLAP;
    return this.box(
      material, (x1 + x2) / 2, (bottom + top) / 2, (z1 + z2) / 2, w, top - bottom, d, colliders,
    );
  }

  // A wall with a doorway cut out of it, made as one solid piece, so there
  // are no seams around the doorway (separate pieces showed thin lines).
  // Centered at (cx, cz); along: 'x' or 'z', the direction it runs;
  // halfLength: half its length; doorHalf: half the doorway's width;
  // doorTop: the doorway's height.
  wallWithDoorway(material, cx, cz, along, halfLength, height, doorHalf, doorTop, colliders) {
    const bottom = -OVERLAP;
    const top = height + OVERLAP;
    const shape = new THREE.Shape([
      new THREE.Vector2(-halfLength, bottom),
      new THREE.Vector2(-doorHalf, bottom),
      new THREE.Vector2(-doorHalf, doorTop),
      new THREE.Vector2(doorHalf, doorTop),
      new THREE.Vector2(doorHalf, bottom),
      new THREE.Vector2(halfLength, bottom),
      new THREE.Vector2(halfLength, top),
      new THREE.Vector2(-halfLength, top),
    ]);
    // The two solid parts beside the doorway block walking.
    const parts = [[-halfLength, -doorHalf], [doorHalf, halfLength]];
    return this.extrudeWall(material, cx, cz, along, shape, parts, colliders);
  }

  // A wall with a window hole in it, also one solid piece. The hole is
  // holeHalf wide on each side of the center, from holeBottom to holeTop.
  // You can't walk through a window, so it collides along its whole length.
  wallWithWindow(material, cx, cz, along, halfLength, height, holeHalf, holeBottom, holeTop, colliders) {
    const bottom = -OVERLAP;
    const top = height + OVERLAP;
    const shape = new THREE.Shape([
      new THREE.Vector2(-halfLength, bottom),
      new THREE.Vector2(halfLength, bottom),
      new THREE.Vector2(halfLength, top),
      new THREE.Vector2(-halfLength, top),
    ]);
    shape.holes.push(new THREE.Path([
      new THREE.Vector2(-holeHalf, holeBottom),
      new THREE.Vector2(-holeHalf, holeTop),
      new THREE.Vector2(holeHalf, holeTop),
      new THREE.Vector2(holeHalf, holeBottom),
    ]));
    const parts = [[-halfLength, halfLength]];
    return this.extrudeWall(material, cx, cz, along, shape, parts, colliders);
  }

  // Shared by the two walls above: turns a flat outline into a wall.
  // parts: [from, to] stretches along the wall that block walking.
  extrudeWall(material, cx, cz, along, shape, parts, colliders) {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: WALL_T, bevelEnabled: false });
    geometry.translate(0, 0, -WALL_T / 2);
    // Texture coordinates from position, matching the other walls.
    const pos = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    const sign = along === 'x' ? 1 : -1; // turning the wall flips its x
    const offset = along === 'x' ? cx : cz;
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const u = Math.abs(normal.getX(i)) > 0.5 ? z : offset + sign * x;
      const v = Math.abs(normal.getY(i)) > 0.5 ? z : y;
      uv.setXY(i, u / TILE, v / TILE);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(cx, 0, cz);
    if (along === 'z') mesh.rotation.y = Math.PI / 2;
    this.group.add(mesh);
    this.solids.push(mesh);
    if (colliders) {
      for (const [a, b] of parts) {
        const p = (t) => (along === 'x' ? this.toWorld(cx + t, cz) : this.toWorld(cx, cz - t));
        colliders.push(segment(p(a), p(b), WALL_T / 2));
      }
    }
    return mesh;
  }

  // A ceiling from (x1, z1) to (x2, z2) at height y, with rectangular
  // openings { x, z, w, d } (w along x, d along z) cut out of it.
  // It's one even grid of small squares, leaving out the squares inside the
  // openings. (An earlier version let Three.js cut the holes, which made
  // long thin triangles; the PS1 wobble opened cracks along them.)
  ceiling(material, x1, z1, x2, z2, y, holes = []) {
    const xs = gridLines([x1, x2, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])]);
    const zs = gridLines([z1, z2, ...holes.flatMap((h) => [h.z - h.d / 2, h.z + h.d / 2])]);
    return this.grid(material, xs, zs, (x, z) => !inHoles(holes, x, z), y, true);
  }

  // A flat floor (down = false) or ceiling (down = true) at height y, on the
  // grid of lines xs and zs: every grid square whose middle passes keep(x, z).
  // Two surfaces built on the same grid lines meet with matching corners,
  // so no crack opens between them.
  grid(material, xs, zs, keep, y, down) {
    const points = [];
    for (const z of zs) for (const x of xs) points.push([x, z]);
    const at = (i, j) => j * xs.length + i;
    const cells = [];
    for (let j = 0; j < zs.length - 1; j++) {
      for (let i = 0; i < xs.length - 1; i++) {
        if (!keep((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue;
        const cell = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        cells.push(down ? cell : cell.reverse());
      }
    }
    return this.flatSurface(material, points, cells, y, down);
  }

  // A ceiling between a polygon outline (corners [[x, z], ...], going around
  // the center) and a round opening of radius r at (0, 0): rings of small
  // pieces from the opening out to the walls, again with no thin triangles.
  ringCeiling(material, corners, r, y) {
    const perSide = Math.max(1, Math.ceil(32 / corners.length));
    const outer = [];
    corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % corners.length];
      for (let k = 0; k < perSide; k++) {
        const t = k / perSide;
        outer.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      }
    });
    const far = Math.max(...corners.map(([x, z]) => Math.hypot(x, z)));
    const rings = Math.max(1, Math.round((far - r) / 2));
    const points = [];
    for (let j = 0; j <= rings; j++) {
      for (const [x, z] of outer) {
        const d = Math.hypot(x, z);
        const s = (r + ((d - r) * j) / rings) / d;
        points.push([x * s, z * s]);
      }
    }
    const n = outer.length;
    const cells = [];
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < n; i++) {
        const i2 = (i + 1) % n;
        cells.push([j * n + i, j * n + i2, (j + 1) * n + i2, (j + 1) * n + i]);
      }
    }
    return this.flatSurface(material, points, cells, y, true);
  }

  // A floor shaped like a fan: triangles from points[0] (the middle) to each
  // pair of neighbors in the rest. Used for the rotunda's floor, split where
  // a hallway's floor squares meet it, so the corners match.
  fan(material, points, y) {
    const cells = [];
    for (let i = 1; i < points.length - 1; i++) cells.push([0, i + 1, i]);
    return this.flatSurface(material, points, cells, y, false);
  }

  // Shared by the surfaces above: points [[x, z], ...] and cells (three or
  // four indexes into points) become one flat mesh at height y, facing down
  // or up.
  flatSurface(material, points, cells, y, down) {
    const pos = [];
    const uv = [];
    const normal = [];
    for (const [x, z] of points) {
      pos.push(x, 0, z);
      uv.push(x / TILE, z / TILE);
      normal.push(0, down ? -1 : 1, 0);
    }
    const index = [];
    for (const [a, b, c, d] of cells) {
      index.push(a, b, c);
      if (d !== undefined) index.push(a, c, d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    this.group.add(mesh);
    return mesh;
  }

  // Puts a flat item (sign, panel, door) at a spot, facing direction (nx, nz).
  place(mesh, x, y, z, nx, nz) {
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.atan2(nx, nz);
    this.group.add(mesh);
    return mesh;
  }
}

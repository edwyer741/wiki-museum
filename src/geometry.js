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
    const hole = { at: 0, half: doorHalf, bottom: -OVERLAP, top: doorTop };
    // The two solid parts beside the doorway block walking.
    const parts = [[-halfLength, -doorHalf], [doorHalf, halfLength]];
    return this.holedWall(material, cx, cz, along, halfLength, height, [hole], parts, colliders);
  }

  // A wall with window holes in it, also one solid piece. windows:
  // [{ at, half, bottom, top }]: each hole is `half` wide on each side of
  // `at` (along the wall, from its center; the holes are placed in pairs
  // around the center, so which end is + doesn't matter), from `bottom` to
  // `top`. You can't walk through a window, so it collides along its whole
  // length.
  wallWithWindows(material, cx, cz, along, halfLength, height, windows, colliders) {
    const parts = [[-halfLength, halfLength]];
    return this.holedWall(material, cx, cz, along, halfLength, height, windows, parts, colliders);
  }

  // Shared by the two walls above: a wall with rectangular holes (same
  // shape as windows above), built as a grid of rectangles with the holes
  // left out, so it has no long thin triangles for the PS1 wobble to crack
  // open. The holes' inner sides are cut on the same grid lines, so their
  // corners match the faces'. parts: [from, to] stretches along the wall
  // that block walking.
  holedWall(material, cx, cz, along, halfLength, height, holes, parts, colliders) {
    const [x0, x1] = [-halfLength, halfLength];
    const [y0, y1] = [-OVERLAP, height + OVERLAP];
    const [zb, zf] = [-WALL_T / 2, WALL_T / 2]; // back and front faces
    const xs = gridLines([x0, x1, ...holes.flatMap((h) => [h.at - h.half, h.at + h.half])]);
    const ys = gridLines([y0, y1, ...holes.flatMap((h) => [Math.max(h.bottom, y0), h.top])]);
    const inHole = (x, y) => holes.some((h) => Math.abs(x - h.at) < h.half && y > h.bottom && y < h.top);
    // Texture coordinates from position, matching the other walls.
    const sign = along === 'x' ? 1 : -1; // turning the wall flips its x
    const offset = along === 'x' ? cx : cz;
    const pos = [];
    const nor = [];
    const uv = [];
    // A flat four-cornered piece (corners in order around it) facing n.
    const quad = (corners, n) => {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const [x, y, z] = corners[i];
        pos.push(x, y, z);
        nor.push(...n);
        const u = n[0] !== 0 ? z : offset + sign * x;
        const v = n[1] !== 0 ? z : y;
        uv.push(u / TILE, v / TILE);
      }
    };
    // Both faces, square by square.
    for (let j = 0; j < ys.length - 1; j++) {
      for (let i = 0; i < xs.length - 1; i++) {
        const [a, b, c, d] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
        if (inHole((a + b) / 2, (c + d) / 2)) continue;
        quad([[a, c, zf], [b, c, zf], [b, d, zf], [a, d, zf]], [0, 0, 1]);
        quad([[b, c, zb], [a, c, zb], [a, d, zb], [b, d, zb]], [0, 0, -1]);
      }
    }
    // A strip across the wall's thickness at x (facing nx) from y = c to d...
    const sideX = (x, c, d, nx) => quad(nx > 0
      ? [[x, c, zb], [x, d, zb], [x, d, zf], [x, c, zf]]
      : [[x, c, zf], [x, d, zf], [x, d, zb], [x, c, zb]], [nx, 0, 0]);
    // ...or at height y (facing ny) from x = a to b.
    const sideY = (y, a, b, ny) => quad(ny > 0
      ? [[a, y, zf], [b, y, zf], [b, y, zb], [a, y, zb]]
      : [[a, y, zb], [b, y, zb], [b, y, zf], [a, y, zf]], [0, ny, 0]);
    const between = (lines, lo, hi) => lines.filter((v) => v >= lo - 1e-6 && v <= hi + 1e-6);
    const strips = (lines, fn) => {
      for (let k = 0; k < lines.length - 1; k++) fn(lines[k], lines[k + 1]);
    };
    // The holes' inner sides.
    for (const h of holes) {
      const [l, r] = [h.at - h.half, h.at + h.half];
      const hy = between(ys, Math.max(h.bottom, y0), h.top);
      strips(hy, (c, d) => { sideX(l, c, d, 1); sideX(r, c, d, -1); });
      const hx = between(xs, l, r);
      strips(hx, (a, b) => {
        sideY(h.top, a, b, -1);
        if (h.bottom > y0) sideY(h.bottom, a, b, 1);
      });
    }
    // The wall's ends and top.
    strips(ys, (c, d) => {
      if (!inHole(x0 + 1e-3, (c + d) / 2)) sideX(x0, c, d, -1);
      if (!inHole(x1 - 1e-3, (c + d) / 2)) sideX(x1, c, d, 1);
    });
    strips(xs, (a, b) => sideY(y1, a, b, 1));

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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

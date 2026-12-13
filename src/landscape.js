// A calm sea with a few low islands, seen only through the windows.
//
// It's a panorama around the viewer, like the sky: it never gets closer as
// you walk. It's drawn only where a window pane marked the screen (with
// the stencil buffer), so the skylights, which have no panes, keep showing
// just the sky. Above the horizon it's see-through except for the islands.

import * as THREE from 'three';
import { SKY_HORIZON } from './textures.js';

export const ISLAND_MAX_DEG = 3; // the tallest island, above the horizon
const SEA_NEAR = [150, 186, 196]; // the sea's own colour, before the haze
const SEA_DEEP = [120, 160, 186];
const ISLAND = [104, 128, 112];
const GLINT = [255, 252, 236];
const PANORAMA_W = 1024;
const PANORAMA_H = 512;
const RADIUS = 20; // any size works: it is drawn at the far end of the depth range

// Islands: where they are (0..1 around), how wide (0..1 of the way around),
// how tall (0..1 of ISLAND_MAX_DEG), and how much of their colour shows
// through the haze (the rest is haze).
const ISLANDS = [
  { at: 0.08, width: 0.05, height: 0.9, strength: 0.46 },
  { at: 0.15, width: 0.02, height: 0.4, strength: 0.38 },
  { at: 0.37, width: 0.07, height: 0.6, strength: 0.42 },
  { at: 0.55, width: 0.025, height: 0.35, strength: 0.36 },
  { at: 0.7, width: 0.04, height: 1, strength: 0.48 },
  { at: 0.76, width: 0.015, height: 0.3, strength: 0.34 },
  { at: 0.9, width: 0.03, height: 0.5, strength: 0.4 },
];

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function makeNoise(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

// The panorama as RGBA pixels, row 0 at the top (straight up), the horizon
// between rows height/2 - 1 and height/2, the last row straight down.
export function paintSea(width, height) {
  const px = new Uint8ClampedArray(width * height * 4);
  const set = (x, y, rgb, a = 255) => {
    const i = (y * width + x) * 4;
    px[i] = rgb[0];
    px[i + 1] = rgb[1];
    px[i + 2] = rgb[2];
    px[i + 3] = a;
  };
  const horizon = height / 2;
  const rand = makeNoise(11);

  // The sea: a little bluer further down, with sparse glints of light.
  for (let y = horizon; y < height; y++) {
    const t = (y - horizon) / horizon; // 0 at the horizon, 1 straight down
    const sea = mix(SKY_HORIZON, mix(SEA_NEAR, SEA_DEEP, t), 0.34 + 0.16 * t);
    for (let x = 0; x < width; x++) {
      set(x, y, rand() < 0.012 ? mix(SKY_HORIZON, GLINT, 0.4) : sea);
    }
  }

  // The islands: soft humps sitting on the horizon.
  const rowsPerDeg = height / 180;
  for (const { at, width: w, height: h, strength } of ISLANDS) {
    const half = (w * width) / 2;
    const tall = h * ISLAND_MAX_DEG * rowsPerDeg;
    const colour = mix(SKY_HORIZON, ISLAND, strength);
    for (let dx = -Math.floor(half); dx <= Math.floor(half); dx++) {
      const rows = Math.floor(tall * Math.cos((dx / half) * (Math.PI / 2)));
      const x = (((Math.round(at * width) + dx) % width) + width) % width;
      for (let r = 1; r <= rows; r++) set(x, horizon - r, colour);
    }
  }
  return px;
}

// The panorama: a sphere around the camera (keep it centred on the camera),
// drawn after the building and before glowing beams.
export function seaPanorama() {
  const top = paintSea(PANORAMA_W, PANORAMA_H);
  // A DataTexture's first row is the bottom.
  const rows = new Uint8Array(top.length);
  const rowBytes = PANORAMA_W * 4;
  for (let y = 0; y < PANORAMA_H; y++) {
    rows.set(top.subarray(y * rowBytes, (y + 1) * rowBytes), (PANORAMA_H - 1 - y) * rowBytes);
  }
  const texture = new THREE.DataTexture(rows, PANORAMA_W, PANORAMA_H);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    alphaTest: 0.5,
    fog: false,
    // Like the sky: pushed to the far end of the depth range (below), so it
    // fills only where nothing in the museum was drawn, even beyond a window.
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    stencilWrite: true, // (needed for the stencil test; Keep changes nothing)
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\ngl_Position.z = gl_Position.w;',
    );
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 32, 16), material);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}

// The sea needs a stencil buffer: without one the stencil test is off, and
// the sea would show everywhere, skylights included. gl: the WebGL context.
export function canShowSea(gl) {
  return gl.getContextAttributes()?.stencil === true;
}

// One material for every pane: draws no colour and no depth, but marks the
// screen (stencil 1) wherever the pane can be seen.
let paneMaterial = null;
function windowPaneMaterial() {
  paneMaterial ??= new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  return paneMaterial;
}

// An invisible pane, width x height, facing +z (place it in a window).
export function windowPane(width, height) {
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), windowPaneMaterial());
  pane.renderOrder = 1;
  return pane;
}

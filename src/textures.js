// Tiny textures drawn with code, so the project has no image files yet.
// Each is 32x32 pixels: PS1 games used very small textures.

import { pixelTexture } from './ps1.js';

function makeCanvas(size = 32) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

// Small random variation, so surfaces don't look perfectly flat.
// Uses a fixed "seed" so the textures look the same every time.
function makeNoise(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

// Checkered marble floor.
export function floorTexture() {
  const c = makeCanvas();
  const g = c.getContext('2d');
  const rand = makeNoise(7);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dark = (x < 16) !== (y < 16);
      const n = Math.floor(rand() * 18);
      g.fillStyle = dark
        ? `rgb(${60 + n},${40 + n},${38 + n})`
        : `rgb(${190 + n},${178 + n},${150 + n})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return pixelTexture(c);
}

// Light gray plaster. Each wing tints it with its own color.
export function wallTexture() {
  const c = makeCanvas();
  const g = c.getContext('2d');
  const rand = makeNoise(42);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = Math.floor(rand() * 22);
      const v = 200 + n;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return pixelTexture(c);
}

// Wooden ceiling planks.
export function ceilingTexture() {
  const c = makeCanvas();
  const g = c.getContext('2d');
  const rand = makeNoise(99);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = Math.floor(rand() * 16);
      const seam = x % 8 === 0 ? -30 : 0;
      g.fillStyle = `rgb(${80 + n + seam},${55 + n + seam},${35 + n + seam})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return pixelTexture(c);
}

// Smooth dark marble for the trim (pillars, display blocks, window frames,
// portal arches, door frames, bench legs, skylight shafts): the same deep
// brown as the floor's dark tiles. Soft, gentle clouding (no speckle) and
// one or two faint pale veins, so it reads as one solid polished stone.
// Everything repeats every 32 pixels, so the texture tiles without a seam.
export function trimTexture() {
  const c = makeCanvas();
  const g = c.getContext('2d');
  const rand = makeNoise(23);
  const TAU = Math.PI * 2;
  // Clouding: random values on a coarse 4x4 grid (wrapping round), blended
  // smoothly between grid points.
  const N = 4;
  const cells = Array.from({ length: N * N }, () => rand());
  const cell = (i, j) => cells[((j + N) % N) * N + ((i + N) % N)];
  const ease = (t) => t * t * (3 - 2 * t);
  const cloud = (x, y) => {
    const fx = (x / 32) * N;
    const fy = (y / 32) * N;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const tx = ease(fx - i);
    const ty = ease(fy - j);
    const top = cell(i, j) + (cell(i + 1, j) - cell(i, j)) * tx;
    const bottom = cell(i, j + 1) + (cell(i + 1, j + 1) - cell(i, j + 1)) * tx;
    return top + (bottom - top) * ty; // 0..1
  };
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      // A faint diagonal vein that wanders a little.
      const along = (x - y + 2.5 * Math.sin((TAU * 2 * y) / 32) + 64) % 32;
      const vein = Math.abs(along - 16) < 0.8 ? 9 : 0;
      const v = Math.round((cloud(x, y) - 0.5) * 12) + vein;
      g.fillStyle = `rgb(${66 + v},${47 + v},${42 + v})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return pixelTexture(c);
}

// The glowing surface inside a portal: a purple and gold spiral, brightest
// in the middle. The edges are plain purple, so the texture can turn (it
// spins slowly in the game) without its corners showing.
export function portalTexture() {
  const size = 64;
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rand = makeNoise(31);
  const purple = [120, 40, 190];
  const gold = [250, 200, 90];
  const rim = [80, 25, 130];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      let rgb = rim;
      if (r < 0.48) {
        // Three spiral arms; gold where an arm is, purple between them.
        const arm = 0.5 + 0.5 * Math.sin(3 * a + r * 22);
        const t = Math.min(1, arm ** 3 + Math.max(0, 0.18 - r) * 4 + rand() * 0.15);
        const fade = Math.min(1, (0.48 - r) * 8); // blends into the rim
        rgb = purple.map((p, i) => {
          const v = p + (gold[i] - p) * t;
          return rim[i] + (v - rim[i]) * fade;
        });
      }
      g.fillStyle = `rgb(${rgb.map(Math.round).join(',')})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return pixelTexture(c, false);
}

// --- The outside: a bright, warm, featureless sky -------------------------

// Warm white straight up, fading to light yellow at the horizon. Below the
// horizon it stays light yellow (no ground: a warm void). The fog is the
// horizon color, so distant things fade into the sky.
export const SKY_TOP = [255, 251, 240];
export const SKY_HORIZON = [246, 230, 178];
const SKY_BANDS = 9; // visible steps in the gradient (PS1-style)

// Wrapped around the whole scene as its background (equirectangular: the
// top row is straight up, the middle row the horizon).
export function skyTexture() {
  const H = 64;
  const c = makeCanvas(4);
  c.height = H;
  const g = c.getContext('2d');
  for (let y = 0; y < H; y++) {
    const up = Math.max(0, 1 - y / (H / 2)); // 1 straight up, 0 at the horizon
    const t = Math.ceil(up ** 0.7 * SKY_BANDS) / SKY_BANDS;
    const rgb = SKY_HORIZON.map((h, i) => Math.round(h + (SKY_TOP[i] - h) * t));
    g.fillStyle = `rgb(${rgb.join(',')})`;
    g.fillRect(0, y, 4, 1);
  }
  return pixelTexture(c, false);
}

// A soft round glow (patches of light on the floor).
export function glowTexture() {
  const c = makeCanvas(16);
  const g = c.getContext('2d');
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const r = Math.hypot(x + 0.5 - 8, y + 0.5 - 8) / 8;
      const a = Math.max(0, 1 - r) ** 1.5;
      g.fillStyle = `rgba(255,240,200,${a.toFixed(3)})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return pixelTexture(c, false);
}

// A beam of light: brightest where it comes in (the top of the texture),
// fading out by the time it reaches the floor.
export function beamTexture() {
  const c = makeCanvas(4);
  c.height = 32;
  const g = c.getContext('2d');
  for (let y = 0; y < 32; y++) {
    const a = 0.2 * (1 - y / 32) ** 1.3;
    g.fillStyle = `rgba(255,240,205,${a.toFixed(3)})`;
    g.fillRect(0, y, 4, 1);
  }
  return pixelTexture(c, false);
}

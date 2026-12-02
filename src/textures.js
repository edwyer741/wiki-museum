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

// Stone for pillars and pedestals.
export function stoneTexture() {
  const c = makeCanvas();
  const g = c.getContext('2d');
  const rand = makeNoise(5);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = Math.floor(rand() * 30);
      const line = y % 16 === 0 ? -40 : 0;
      g.fillStyle = `rgb(${170 + n + line},${165 + n + line},${150 + n + line})`;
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

// What you see through a window: sky, distant hills, near hills with a
// tree line. One palette per time of day. It wraps once around a curved
// panorama: x = 64 is straight out through the window.
const SKIES = {
  dawn: {
    top: [70, 80, 150], horizon: [250, 170, 140], far: [125, 100, 150], near: [65, 60, 95],
    trees: [38, 40, 64], sun: { rgb: [255, 228, 176], x: 54, y: 35, r: 5 },
  },
  midday: {
    top: [60, 130, 220], horizon: [190, 222, 245], far: [110, 150, 150], near: [74, 132, 62],
    trees: [40, 88, 42], sun: { rgb: [255, 250, 220], x: 74, y: 22, r: 4 },
  },
  dusk: {
    top: [52, 30, 92], horizon: [245, 122, 62], far: [112, 60, 92], near: [62, 36, 62],
    trees: [36, 20, 42], sun: { rgb: [255, 176, 84], x: 68, y: 40, r: 7 },
  },
  night: {
    top: [6, 8, 24], horizon: [30, 42, 82], far: [26, 32, 58], near: [14, 18, 34],
    trees: [8, 10, 20], moon: { rgb: [235, 235, 210], x: 56, y: 24, r: 4 }, stars: true,
  },
};
export const TIMES_OF_DAY = Object.keys(SKIES);

// 128x64. The horizon is about 30% up from the bottom (row 45), so it sits
// near eye level on the backdrop behind a window (see buildWindow).
export function landscapeTexture(time) {
  const sky = SKIES[time];
  const W = 128;
  const H = 64;
  const c = makeCanvas(W);
  c.height = H;
  const g = c.getContext('2d');
  const rand = makeNoise(17 + TIMES_OF_DAY.indexOf(time) * 101);
  const rgb = (v) => `rgb(${v.map(Math.round).join(',')})`;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  // Sky: top color down to the horizon color, in bands (PS1-style).
  const skyAt = (y) => mix(sky.top, sky.horizon, Math.floor(Math.min(1, y / 45) ** 1.6 * 12) / 12);
  for (let y = 0; y < H; y++) {
    g.fillStyle = rgb(skyAt(y));
    g.fillRect(0, y, W, 1);
  }
  if (sky.stars) {
    for (let i = 0; i < 90; i++) {
      const v = 120 + rand() * 135;
      g.fillStyle = rgb([v, v, v * 0.95]);
      g.fillRect(Math.floor(rand() * W), Math.floor(rand() * 38), 1, 1);
    }
  }
  // color: a color, or a function giving the color for each row.
  const disc = ({ rgb: color, x, y, r }) => {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      g.fillStyle = rgb(typeof color === 'function' ? color(y + dy) : color);
      g.fillRect(x - half, y + dy, half * 2 + 1, 1);
    }
  };
  if (sky.sun) disc(sky.sun);
  if (sky.moon) {
    disc(sky.moon);
    // Crescent: cover part of the moon with sky (matching the sky's bands).
    disc({ ...sky.moon, rgb: skyAt, x: sky.moon.x + 2, y: sky.moon.y - 1 });
  }

  // Hills: a distant range, then nearer hills topped with trees.
  const ridge = (x, base, a, b, phase) =>
    Math.round(base + a * Math.sin(x * 0.09 + phase) + b * Math.sin(x * 0.23 + phase * 2));
  for (let x = 0; x < W; x++) {
    const far = ridge(x, 37, 3, 1.5, 0.5);
    g.fillStyle = rgb(sky.far);
    g.fillRect(x, far, 1, H - far);
    const near = ridge(x, 42, 2, 1, 2.1);
    // Trees: little bumps along the near hills.
    const tree = near - (x % 3 === 1 ? 3 : 2) - Math.floor(rand() * 2);
    g.fillStyle = rgb(sky.trees);
    g.fillRect(x, tree, 1, near - tree + 1);
    g.fillStyle = rgb(sky.near);
    g.fillRect(x, near + 1, 1, H - near - 1);
  }
  // A few darker speckles on the near hills.
  for (let i = 0; i < 60; i++) {
    g.fillStyle = rgb(mix(sky.near, sky.trees, 0.5));
    g.fillRect(Math.floor(rand() * W), 46 + Math.floor(rand() * 18), 1, 1);
  }
  return pixelTexture(c, false);
}

// Plain-color edges for the window backdrop's top and bottom.
export function skyColors(time) {
  const sky = SKIES[time];
  return { top: sky.top, ground: sky.near };
}

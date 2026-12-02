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

// Plaster wall with a darker trim band along the bottom.
export function wallTexture() {
  const c = makeCanvas();
  const g = c.getContext('2d');
  const rand = makeNoise(42);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = Math.floor(rand() * 14);
      g.fillStyle = `rgb(${150 + n},${60 + n},${55 + n})`;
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

// A wall sign. This is our first test of "text on the walls":
// can players read it at PS1 resolution?
export function plaqueTexture(title, lines = []) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#2a1a10';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#c89040';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 250, 122);
  g.fillStyle = '#f0d080';
  g.textAlign = 'center';
  g.font = 'bold 26px "Courier New", monospace';
  g.fillText(title, 128, 42);
  g.font = 'bold 16px "Courier New", monospace';
  lines.forEach((line, i) => g.fillText(line, 128, 72 + i * 20));
  return pixelTexture(c, false);
}

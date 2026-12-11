// Text drawn onto small images (canvases) that hang in the museum:
// signs, door titles and text panels.
//
// A big article can have hundreds of labels, so they are created lazily:
// a label's image is only drawn when the player gets close, and thrown away
// again when they walk far off. (Fog hides anything far away anyway.)

import * as THREE from 'three';
import { pixelTexture } from './ps1.js';
import { paintPicture } from './picture-paint.js';

const measurer = document.createElement('canvas').getContext('2d');

// Text panel image size and font. Panels show up to PANEL_LINES lines.
export const PANEL = {
  w: 256,
  h: 160,
  pad: 8,
  font: 'bold 13px Arial, sans-serif',
  lineH: 15,
};
export const PANEL_LINES = Math.floor((PANEL.h - PANEL.pad * 2) / PANEL.lineH);

// Breaks text into lines no wider than maxWidth pixels.
// A "\n" in the text always starts a new line (used for list items).
export function wrapText(text, font, maxWidth) {
  measurer.font = font;
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ').filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (line && measurer.measureText(test).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

// A sign: text centered, made as large as fits (up to 3 lines).
export function drawSign(text, options = {}) {
  const {
    w = 256, h = 64, bg = '#2a1a10', fg = '#f0d080', border = '#c89040',
    maxSize = 28,
  } = options;
  const canvas = makeCanvas(w, h);
  const g = canvas.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = border;
  g.lineWidth = 4;
  g.strokeRect(2, 2, w - 4, h - 4);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const maxWidth = w - 16;
  let size = maxSize;
  let lines = [];
  for (; size >= 8; size--) {
    const font = `bold ${size}px Arial, sans-serif`;
    lines = wrapText(text, font, maxWidth);
    const fitsWidth = lines.every((l) => measurer.measureText(l).width <= maxWidth);
    if (fitsWidth && lines.length <= 3 && lines.length * size * 1.15 <= h - 10) break;
  }
  g.font = `bold ${size}px Arial, sans-serif`;
  const lineH = size * 1.15;
  const top = h / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => g.fillText(line, w / 2, top + i * lineH, maxWidth));
  return canvas;
}

// The image size (in pixels) a text panel needs: just big enough for its
// lines, so short text gets a small panel instead of a mostly empty one.
export function panelSize(lines) {
  measurer.font = PANEL.font;
  const widest = Math.max(...lines.map((l) => measurer.measureText(l).width));
  return {
    w: Math.min(PANEL.w, Math.max(96, Math.ceil(widest) + PANEL.pad * 2 + 2)),
    h: PANEL.pad * 2 + lines.length * PANEL.lineH,
  };
}

// A text panel: up to PANEL_LINES lines of left-aligned text.
export function drawPanel(lines) {
  const { w, h } = panelSize(lines);
  const canvas = makeCanvas(w, h);
  const g = canvas.getContext('2d');
  g.fillStyle = '#ece2c8';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#6a5030';
  g.lineWidth = 4;
  g.strokeRect(2, 2, w - 4, h - 4);
  g.fillStyle = '#20160c';
  g.font = PANEL.font;
  g.textBaseline = 'top';
  lines.forEach((line, i) => g.fillText(line, PANEL.pad, PANEL.pad + i * PANEL.lineH));
  return canvas;
}

// A wing's directory sign: a big title (readable from across the room),
// then smaller rows. Returns the canvas's size first, so the sign can be
// built at the right size before it's drawn.
const DIRECTORY = {
  w: 256, pad: 10, titleFont: 'bold 26px Arial, sans-serif', titleH: 28, gap: 8,
};
export function directoryLayout(title, rows) {
  const titleLines = wrapText(title, DIRECTORY.titleFont, DIRECTORY.w - DIRECTORY.pad * 2).slice(0, 2);
  const h = DIRECTORY.pad * 2 + titleLines.length * DIRECTORY.titleH + DIRECTORY.gap
    + rows.length * PANEL.lineH;
  return { w: DIRECTORY.w, h, titleLines, rows };
}

// Dark and gold, like the doors and the other signs: everything that helps
// you find your way looks alike (cream is for the article's own text).
export function drawDirectory({ w, h, titleLines, rows }) {
  const canvas = makeCanvas(w, h);
  const g = canvas.getContext('2d');
  g.fillStyle = '#2a1a10';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c89040';
  g.lineWidth = 4;
  g.strokeRect(2, 2, w - 4, h - 4);
  g.fillStyle = '#f0d080';
  g.textBaseline = 'top';
  g.textAlign = 'center';
  g.font = DIRECTORY.titleFont;
  titleLines.forEach((line, i) => g.fillText(line, w / 2, DIRECTORY.pad + i * DIRECTORY.titleH, w - 8));
  // A list reads best left-aligned; a single line sits centered under the title.
  const single = rows.length === 1;
  g.textAlign = single ? 'center' : 'left';
  g.font = PANEL.font;
  g.fillStyle = '#e0c890';
  const top = DIRECTORY.pad + titleLines.length * DIRECTORY.titleH + DIRECTORY.gap;
  const x = single ? w / 2 : DIRECTORY.pad;
  rows.forEach((row, i) => g.fillText(row, x, top + i * PANEL.lineH, w - DIRECTORY.pad * 2));
  return canvas;
}

// Keeps track of labels and draws or discards their images by distance.
// Drawing an image takes a moment, so only a few are drawn per frame (nearest
// first), which avoids stutter when you walk into a wing full of labels.
export class LabelSet {
  constructor() {
    this.items = [];
  }

  // mesh: a flat mesh with its own material. draw: returns a canvas.
  // near: distance at which the label is drawn. The default is just past the
  // fog, so labels are ready before you can see them.
  add(mesh, draw, near = 21) {
    mesh.visible = false;
    mesh.updateWorldMatrix(true, false);
    mesh.userData.worldPos = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
    mesh.userData.draw = draw;
    mesh.userData.near = near;
    this.items.push(mesh);
  }

  // budget: { left: number } shared between label sets: how many images may
  // still be drawn this frame.
  update(playerPos, budget) {
    const waiting = [];
    for (const mesh of this.items) {
      const { worldPos, near, wanted, failed } = mesh.userData;
      const d = worldPos.distanceTo(playerPos);
      if (!wanted && !failed && d < near) waiting.push([d, mesh]);
      else if (wanted && d > near + 8) this.unload(mesh);
    }
    waiting.sort((a, b) => a[0] - b[0]);
    for (const [, mesh] of waiting) {
      if (budget.left <= 0) break;
      this.load(mesh);
      budget.left--;
    }
  }

  // draw() returns a canvas, or a Promise of one (for pictures that have to
  // be downloaded first).
  load(mesh) {
    mesh.userData.wanted = true;
    const result = mesh.userData.draw();
    if (!(result instanceof Promise)) {
      this.show(mesh, result);
      return;
    }
    result
      .then((canvas) => {
        // Skip if the player walked away while it was downloading.
        if (mesh.userData.wanted && !mesh.material.map) this.show(mesh, canvas);
      })
      .catch((err) => {
        console.warn('Could not load picture', err);
        mesh.userData.failed = true;
      });
  }

  show(mesh, canvas) {
    mesh.material.map = pixelTexture(canvas, false, true);
    mesh.material.needsUpdate = true;
    mesh.visible = true;
  }

  unload(mesh) {
    mesh.userData.wanted = false;
    if (!mesh.material.map) return;
    mesh.material.map.dispose();
    mesh.material.map = null;
    mesh.material.needsUpdate = true;
    mesh.visible = false;
  }

  unloadAll() {
    for (const mesh of this.items) this.unload(mesh);
  }
}

// --- Pictures ------------------------------------------------------------------

const PICTURE_MAX = 128; // pixels: small on purpose, for the PS1 look
const pictures = new Map(); // url -> Promise of a small canvas

// Downloads a picture and shrinks it to at most PICTURE_MAX pixels across.
// Each picture is only downloaded once per session.
export function loadPicture(url) {
  if (!pictures.has(url)) {
    pictures.set(
      url,
      (async () => {
        const img = new Image();
        img.crossOrigin = 'anonymous'; // needed to use it as a 3D texture
        img.src = url;
        await img.decode();
        const scale = Math.min(1, PICTURE_MAX / Math.max(img.width, img.height));
        const canvas = makeCanvas(
          Math.max(1, Math.round(img.width * scale)),
          Math.max(1, Math.round(img.height * scale)),
        );
        paintPicture(canvas.getContext('2d'), img, canvas.width, canvas.height);
        return canvas;
      })(),
    );
    // Forget failures, so a later visit can try again.
    pictures.get(url).catch(() => pictures.delete(url));
  }
  return pictures.get(url);
}

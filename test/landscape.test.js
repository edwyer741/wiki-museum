import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { paintSea, seaPanorama, windowPane, canShowSea, ISLAND_MAX_DEG } from '../src/landscape.js';
import { SKY_HORIZON } from '../src/textures.js';

const W = 256;
const H = 512;
const px = paintSea(W, H);
const alpha = (x, y) => px[(y * W + x) * 4 + 3];
const rgb = (x, y) => [0, 1, 2].map((i) => px[(y * W + x) * 4 + i]);
const rowsAbove = (y) => H / 2 - y; // pixel rows between this row and the horizon (1 = just above)

test('nothing is painted more than 3 degrees above the horizon', () => {
  const limit = Math.ceil((ISLAND_MAX_DEG * H) / 180);
  assert.ok(ISLAND_MAX_DEG <= 3);
  for (let y = 0; y < H / 2; y++) {
    if (rowsAbove(y) <= limit) continue;
    for (let x = 0; x < W; x++) assert.equal(alpha(x, y), 0, `row ${y}`);
  }
});

test('the sea fills everything below the horizon', () => {
  for (let y = H / 2; y < H; y++) for (let x = 0; x < W; x++) assert.equal(alpha(x, y), 255);
});

test('islands rise just above the horizon', () => {
  let opaque = 0;
  for (let x = 0; x < W; x++) if (alpha(x, H / 2 - 1) === 255) opaque++;
  assert.ok(opaque > 0, 'some island pixels');
  assert.ok(opaque < W / 2, 'mostly open sea');
});

test('every painted pixel stays close to the horizon haze', () => {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (alpha(x, y) === 0) continue;
      rgb(x, y).forEach((v, i) => assert.ok(Math.abs(v - SKY_HORIZON[i]) <= 0.4 * 255, `(${x}, ${y})`));
    }
  }
});

test('a window pane marks the screen without drawing anything', () => {
  const pane = windowPane(2, 3);
  const m = pane.material;
  assert.equal(pane.renderOrder, 1);
  assert.equal(m.colorWrite, false);
  assert.equal(m.depthWrite, false);
  assert.equal(m.stencilWrite, true);
  assert.equal(m.stencilRef, 1);
  assert.equal(m.stencilFunc, THREE.AlwaysStencilFunc);
  assert.equal(m.stencilZPass, THREE.ReplaceStencilOp);
});

test('the sea draws only where a window pane marked the screen', () => {
  const sea = seaPanorama();
  const m = sea.material;
  assert.equal(sea.renderOrder, 2);
  assert.equal(m.stencilWrite, true);
  assert.equal(m.stencilRef, 1);
  assert.equal(m.stencilFunc, THREE.EqualStencilFunc);
  assert.equal(m.stencilZPass, THREE.KeepStencilOp);
  assert.equal(m.fog, false);
});

test('the sea fills only what nothing in the museum covers, like the sky', () => {
  const m = seaPanorama().material;
  assert.equal(m.depthTest, true);
  assert.equal(m.depthWrite, false);
  assert.equal(m.depthFunc, THREE.LessEqualDepth);
  const shader = { vertexShader: 'a\n#include <project_vertex>\nb' };
  m.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /#include <project_vertex>\s*gl_Position\.z = gl_Position\.w;/);
});

test('no sea without a stencil buffer (it would show everywhere, skylights too)', () => {
  const gl = (stencil) => ({ getContextAttributes: () => ({ stencil }) });
  assert.equal(canShowSea(gl(true)), true);
  assert.equal(canShowSea(gl(false)), false);
  assert.equal(canShowSea({ getContextAttributes: () => null }), false);
});

test('the sea sits well inside the camera\'s 45 m view distance', () => {
  assert.ok(seaPanorama().geometry.parameters.radius <= 30);
});

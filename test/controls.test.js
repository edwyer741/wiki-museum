import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a browser for PlayerControls: it listens for keys here.
const handlers = {};
const on = (type, fn) => ((handlers[type] ??= []).push(fn));
globalThis.document = { addEventListener: on, pointerLockElement: null };
globalThis.window = { addEventListener: on };
const { PlayerControls } = await import('../src/controls.js');

const key = (type, code, repeat = false) => handlers[type].forEach((fn) => fn({ code, repeat }));
const camera = { position: { set(x, y) { this.y = y; } }, rotation: { set() {}, order: '' } };
const mouse = (dx, dy) => handlers.mousemove.forEach((fn) => fn({ movementX: dx, movementY: dy }));

function player() {
  for (const k of Object.keys(handlers)) delete handlers[k];
  const p = new PlayerControls(camera, {});
  p.locked = true;
  return p;
}
// Meters moved in one 0.1 s step.
function stepDistance(p) {
  const [x, z] = [p.x, p.z];
  p.update(0.1);
  return +Math.hypot(p.x - x, p.z - z).toFixed(3);
}
const WALK = 0.35;
const SPRINT = 0.7;

test('walking without Shift is walking', () => {
  const p = player();
  key('keydown', 'KeyW');
  assert.equal(stepDistance(p), WALK);
});
test('one press of Shift keeps you sprinting after you let go, while you keep moving', () => {
  const p = player();
  key('keydown', 'KeyW');
  key('keydown', 'ShiftLeft');
  key('keyup', 'ShiftLeft');
  assert.equal(stepDistance(p), SPRINT);
  assert.equal(stepDistance(p), SPRINT);
  key('keydown', 'KeyD'); // changing direction isn't stopping
  key('keyup', 'KeyW');
  assert.equal(stepDistance(p), SPRINT);
  key('keydown', 'KeyW');
  key('keyup', 'KeyD');
  assert.equal(stepDistance(p), SPRINT);
});
test('stopping ends the sprint: Shift has to be pressed again', () => {
  const p = player();
  key('keydown', 'KeyW');
  key('keydown', 'ShiftRight');
  key('keyup', 'ShiftRight');
  stepDistance(p);
  key('keyup', 'KeyW');
  assert.equal(stepDistance(p), 0);
  key('keydown', 'KeyW');
  assert.equal(stepDistance(p), WALK);
  key('keydown', 'ShiftLeft');
  assert.equal(stepDistance(p), SPRINT);
});
test('Shift pressed just before moving still starts a sprint', () => {
  const p = player();
  key('keydown', 'ShiftLeft');
  key('keyup', 'ShiftLeft');
  p.update(0.1);
  key('keydown', 'KeyW');
  assert.equal(stepDistance(p), SPRINT);
});
test('pausing ends the sprint', () => {
  const p = player();
  key('keydown', 'KeyW');
  key('keydown', 'ShiftLeft');
  key('keyup', 'ShiftLeft');
  stepDistance(p);
  p.locked = false; // Esc: the game pauses
  p.update(0.1);
  p.locked = true;
  key('keydown', 'KeyW');
  assert.equal(stepDistance(p), WALK);
});

// Footsteps: count onStep over ten 0.1 s frames.
function stepsOver(p, frames = 10) {
  let n = 0;
  p.onStep = () => n++;
  for (let i = 0; i < frames; i++) p.update(0.1);
  return n;
}
test('a step every half bob while walking', () => {
  const p = player();
  key('keydown', 'KeyW');
  assert.equal(stepsOver(p), 2);
  key('keyup', 'KeyW');
  const q = player();
  key('keydown', 'KeyW');
  key('keydown', 'ShiftLeft');
  key('keyup', 'ShiftLeft');
  assert.equal(stepsOver(q), 4);
  key('keyup', 'KeyW');
});
test('no steps while frozen', () => {
  const p = player();
  p.frozen = true;
  key('keydown', 'KeyW');
  assert.equal(stepsOver(p), 0);
  key('keyup', 'KeyW');
});
test('no steps while pushing into a wall', () => {
  const p = player();
  p.colliders = [{ ax: -5, az: -0.45, bx: 5, bz: -0.45, r: 0.05 }];
  key('keydown', 'KeyW');
  assert.equal(stepsOver(p), 0);
  key('keyup', 'KeyW');
});

test('sensitivity scales mouse look', () => {
  const p = player();
  p.lookScale = 2;
  mouse(10, 0);
  assert.ok(Math.abs(p.yaw - -10 * 0.0022 * 2) < 1e-12);
});

test('invert flips up and down only', () => {
  const p = player();
  p.invertY = true;
  mouse(10, 10);
  assert.ok(p.pitch > 0);
  assert.ok(p.yaw < 0);
});

test('head bob off keeps the camera level but keeps the steps', () => {
  const p = player();
  p.headBob = false;
  key('keydown', 'KeyW');
  const heights = new Set();
  let n = 0;
  p.onStep = () => n++;
  for (let i = 0; i < 10; i++) {
    p.update(0.1);
    heights.add(camera.position.y);
  }
  key('keyup', 'KeyW');
  assert.deepEqual([...heights], [1.6]);
  assert.equal(n, 2); // as in 'a step every half bob while walking'
});

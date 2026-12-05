import { test } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a browser for PlayerControls: it listens for keys here.
const handlers = {};
const on = (type, fn) => ((handlers[type] ??= []).push(fn));
globalThis.document = { addEventListener: on, pointerLockElement: null };
globalThis.window = { addEventListener: on };
const { PlayerControls } = await import('../src/controls.js');

const key = (type, code, repeat = false) => handlers[type].forEach((fn) => fn({ code, repeat }));
const camera = { position: { set() {} }, rotation: { set() {}, order: '' } };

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

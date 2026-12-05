import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOptions, lookScale, OPTION_DEFAULTS } from '../src/options.js';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}
const all = (o) => [o.sensitivity, o.fov, o.headBob, o.invert];

test('opens at the game as it was', () => {
  const o = createOptions(fakeStorage());
  assert.deepEqual(all(o), [5, 70, true, false]);
  assert.deepEqual(OPTION_DEFAULTS, { sensitivity: 5, fov: 70, headBob: true, invert: false });
});

test('remembers changes', () => {
  const s = fakeStorage();
  const o = createOptions(s);
  o.set('sensitivity', 8);
  o.set('fov', 85);
  o.set('headBob', false);
  o.set('invert', true);
  assert.deepEqual(all(createOptions(s)), [8, 85, false, true]);
});

test('values snap to their stops', () => {
  const o = createOptions(fakeStorage());
  o.set('fov', 72);
  assert.equal(o.fov, 70);
  o.set('fov', 200);
  assert.equal(o.fov, 90);
  o.set('sensitivity', 0);
  assert.equal(o.sensitivity, 1);
  o.set('sensitivity', '7'); // slider values are strings
  assert.equal(o.sensitivity, 7);
});

test('broken saved values fall back', () => {
  const s = fakeStorage();
  s.setItem('wikiMuseum.options', JSON.stringify({ sensitivity: 'x', fov: null, headBob: 'yes', invert: 3 }));
  assert.deepEqual(all(createOptions(s)), [5, 70, true, false]);
  s.setItem('wikiMuseum.options', '{not json');
  assert.equal(createOptions(s).fov, 70);
});

test('blocked storage still works for this visit', () => {
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const o = createOptions(bad);
  o.set('fov', 80);
  assert.equal(o.fov, 80);
});

test('onChange fires', () => {
  const o = createOptions(fakeStorage());
  let n = 0;
  o.onChange(() => n++);
  o.set('invert', true);
  assert.equal(n, 1);
});

test('sensitivity 5 is the old speed, each stop a quarter faster', () => {
  assert.equal(lookScale(5), 1);
  assert.ok(Math.abs(lookScale(6) - 1.25) < 1e-9);
  assert.ok(Math.abs(lookScale(1) - 1.25 ** -4) < 1e-9);
});

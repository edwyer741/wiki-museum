import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaver } from '../src/saver.js';
import { loadState } from '../src/race.js';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('save writes the snapshot', () => {
  const storage = fakeStorage();
  createSaver(storage, () => ({ run: 1 })).save();
  assert.deepEqual(loadState(storage), { run: 1 });
});

test('a null snapshot skips the save', () => {
  const storage = fakeStorage();
  createSaver(storage, () => null).save();
  assert.equal(loadState(storage), null);
});

test('leave clears the save', () => {
  const storage = fakeStorage();
  const saver = createSaver(storage, () => ({ run: 1 }));
  saver.save();
  saver.leave();
  assert.equal(loadState(storage), null);
});

test('no save after leaving (the page-close save)', () => {
  const storage = fakeStorage();
  const saver = createSaver(storage, () => ({ run: 1 }));
  saver.save();
  saver.leave();
  saver.save();
  assert.equal(loadState(storage), null);
});

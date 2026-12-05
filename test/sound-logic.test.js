import { test } from 'node:test';
import assert from 'node:assert/strict';
import { volumeGain, stepsCrossed, nextStepIndex, loopStartAt, LOOP_OVERLAP, LOOP_FADE, LEVELS } from '../src/sound-logic.js';

test('volume follows a curve', () => {
  assert.equal(volumeGain(0), 0);
  assert.equal(volumeGain(100), 1);
  assert.ok(Math.abs(volumeGain(60) - 0.36) < 1e-9);
});

test('a step each half bob', () => {
  assert.equal(stepsCrossed(0, 9), 2);
  assert.equal(stepsCrossed(3.1, 3.2), 1);
  assert.equal(stepsCrossed(1, 2), 0);
});

test('never the same step twice in a row', () => {
  const values = [0, 0.5, 0.999];
  let i = 0;
  const random = () => values[i++ % values.length];
  for (let k = 0; k < 50; k++) {
    const n = nextStepIndex(2, 6, random);
    assert.notEqual(n, 2);
    assert.ok(n >= 0 && n <= 5 && Number.isInteger(n));
  }
});

test('the next copy starts 10 s before the end', () => {
  assert.equal(LOOP_OVERLAP, 10);
  assert.equal(LOOP_FADE, 8);
  assert.equal(loopStartAt(1686), 1676);
});

test('footsteps are the quietest effect but the hum', () => {
  assert.ok(LEVELS.step < LEVELS.door);
  assert.ok(LEVELS.hum < LEVELS.step);
});

test('the reader closes more softly than it opens', () => {
  assert.ok(LEVELS.readerClose < LEVELS.readerOpen);
});

test('the music sits well below its slider', () => {
  assert.ok(LEVELS.music <= 0.5);
});

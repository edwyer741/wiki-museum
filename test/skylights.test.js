import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomSkylightLength, hallSkylight, spineSkylightLength, glowSize } from '../src/skylights.js';

test('a room skylight runs the room\'s length, leaving 2.5 m at each end', () => {
  assert.equal(roomSkylightLength(20), 15);
  assert.equal(roomSkylightLength(12), 7);
});

test('a short room keeps its 2 m skylight', () => {
  assert.equal(roomSkylightLength(7), 2);
  assert.equal(roomSkylightLength(4), 2);
});

test('a pillared hall skylight fills the gap between two equal slices', () => {
  assert.deepEqual(hallSkylight(10, 7, 7), { u: 10, length: 3 });
});

test('a pillared hall skylight sits midway between pillars of uneven slices', () => {
  assert.deepEqual(hallSkylight(10, 7, 11), { u: 11, length: 5 });
});

test('a pillared hall skylight is never under 2 m', () => {
  assert.equal(hallSkylight(10, 5, 5).length, 2);
});

test('central hall skylights grow to 5 m but keep 4 m between them', () => {
  assert.equal(spineSkylightLength(9), 5);
  assert.equal(spineSkylightLength(8.5), 4.5);
  assert.equal(spineSkylightLength(6), 2.4);
});

test('the floor glow stays 1.5 times a small skylight', () => {
  assert.equal(glowSize(2), 3);
  assert.equal(glowSize(3), 4.5);
});

test('the floor glow of a long skylight is only 1.5 m longer', () => {
  assert.equal(glowSize(15), 16.5);
});

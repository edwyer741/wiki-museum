import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hangPictures } from '../src/hang-pictures.js';

// Hand-built rooms, shaped like museum.js's layoutRoom: far-wall spots, the
// display block's four faces, then side-wall gaps ({ width, t }).
const img = (name) => ({ file: `File:${name}.jpg` });
const roomSpots = () => [
  { kind: 'far' },
  { kind: 'kiosk', face: 'front' },
  { kind: 'far' },
  { kind: 'kiosk', face: 'back' },
  { kind: 'kiosk', face: 'end', side: 1 },
  { kind: 'kiosk', face: 'end', side: -1 },
  { width: 2, t: 1 },
  { width: 2, t: 4 },
];
const makeRooms = (imagesByRoom) => imagesByRoom.map((images) => ({ clusters: [], images, spots: roomSpots() }));
// The short name of the picture in every spot, room by room (null = empty).
const hung = (rooms) => rooms.map((r) => r.spots.map((s) => s.image?.file.slice(5, -4) ?? null));

const A = img('A');
const B = img('B');
const SIX = ['A', 'B', 'C', 'D', 'E', 'F'].map(img);

// Golden results: recorded from the hanging code as it was before borrowed
// pictures, so we notice if anything changes for an article that borrows none.
const GOLDEN_SMALL = [
  ['B', 'A', null, null, null, null, null, null],
  ['A', 'B', null, null, null, null, null, null],
  ['B', 'A', null, null, null, null, null, null],
];
const GOLDEN_OWN_ONLY = [
  [null, null, null, null, null, null, null, null],
  ['A', null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
];
const GOLDEN_SIX = [
  ['A', 'B', 'E', 'F', 'D', 'C', null, null],
  ['C', 'D', 'B', 'E', 'F', 'A', null, null],
  ['E', 'F', 'A', 'C', 'D', 'B', null, null],
];

test('golden: 3 rooms, a pool of 2 pictures, 1 of them in room 2', () => {
  const rooms = makeRooms([[], [A], []]);
  hangPictures(rooms, [A, B]);
  assert.deepEqual(hung(rooms), GOLDEN_SMALL);
});

test('golden: an empty pool hangs only the rooms\' own pictures', () => {
  const rooms = makeRooms([[], [A], []]);
  hangPictures(rooms, []);
  assert.deepEqual(hung(rooms), GOLDEN_OWN_ONLY);
});

test('golden: 3 rooms, a pool of 6 pictures, 3 of them in rooms', () => {
  const rooms = makeRooms([[SIX[0], SIX[1]], [], [SIX[4]]]);
  hangPictures(rooms, SIX);
  assert.deepEqual(hung(rooms), GOLDEN_SIX);
});

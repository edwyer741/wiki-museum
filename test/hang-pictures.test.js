import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hangPictures, canBorrow, previewOrder } from '../src/hang-pictures.js';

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

// ---------------------------------------------------------------------------
// Borrowed pictures: main pictures of linked articles, each with `from`, the
// door it came from.

const borrowedImg = (name, from) => ({ file: `File:${name}.jpg`, from });
const far = (n) => Array.from({ length: n }, () => ({ kind: 'far' }));
const spotsWith = (rooms, pick) => rooms.flatMap((r) => r.spots.filter((s) => s.image && pick(s.image)));
const filesIn = (rooms) => rooms.flatMap((r) => r.spots.map((s) => s.image?.file).filter(Boolean));
const countOf = (rooms, file) => filesIn(rooms).filter((f) => f === file).length;
// Watches every spot and notes each picture as it's hung: a list of
// [room index, file] pairs, in the order they were hung.
const recordOrder = (rooms) => {
  const order = [];
  rooms.forEach((room, i) => room.spots.forEach((spot) => {
    let image;
    Object.defineProperty(spot, 'image', {
      get: () => image,
      set: (v) => { image = v; order.push([i, v.file]); },
    });
  }));
  return order;
};

test('canBorrow: never the display block\'s front or back, or a feature spot', () => {
  assert.equal(canBorrow({ kind: 'kiosk', face: 'front' }), false);
  assert.equal(canBorrow({ kind: 'kiosk', face: 'back' }), false);
  assert.equal(canBorrow({ kind: 'feature' }), false);
  assert.equal(canBorrow({ kind: 'kiosk', face: 'end', side: 1 }), true);
  assert.equal(canBorrow({ kind: 'far' }), true);
  assert.equal(canBorrow({ kind: 'entrance', z: 1 }), true);
  assert.equal(canBorrow({ width: 2, t: 1 }), true);
  assert.equal(canBorrow({ upper: true }), true);
});

test('a bare wing hangs a door\'s picture in that door\'s room', () => {
  const rooms = makeRooms([[], [], []]);
  rooms[0].clusters = [['Octopus']];
  rooms[1].clusters = [['Cuttlefish', 'Squid'], ['Nautilus']];
  // Note which room each picture is hung in, in the order they're hung (it
  // repeats in the other rooms later, as there's nothing else to hang).
  const order = recordOrder(rooms);
  const sq = borrowedImg('Sq', 'Squid');
  hangPictures(rooms, [], [sq]);
  assert.deepEqual(order[0], [1, sq.file]);
});

test('borrowed pictures never take text spots', () => {
  // Only text spots free: nothing borrowed hangs.
  const textOnly = [{ clusters: [['Squid']], images: [], spots: [{ kind: 'kiosk', face: 'front' }, { kind: 'kiosk', face: 'back' }, { kind: 'feature' }] }];
  hangPictures(textOnly, [], [borrowedImg('Sq', 'Squid'), borrowedImg('X', 'Elsewhere')]);
  assert.deepEqual(filesIn(textOnly), []);

  // A full wing with lots of borrowed pictures: they all sit in allowed spots.
  const rooms = makeRooms([[], [A], []]);
  rooms.forEach((r, i) => { r.clusters = [[`Door ${i}`]]; });
  const borrowed = ['P', 'Q', 'R', 'S', 'T'].map((n, i) => borrowedImg(n, i < 3 ? `Door ${i}` : 'Elsewhere'));
  hangPictures(rooms, [A], borrowed);
  const held = spotsWith(rooms, (image) => image.from);
  assert.ok(held.length > 0);
  for (const spot of held) assert.ok(canBorrow(spot), JSON.stringify(spot));
});

test('own pictures appear once per wing before borrowed ones', () => {
  // 3 rooms of 2 spots: 6 spots for 3 own pictures and 2 borrowed.
  const rooms = [0, 1, 2].map((i) => ({ clusters: [[`Door ${i}`]], images: i === 0 ? [SIX[0]] : [], spots: far(2) }));
  const pool = SIX.slice(0, 3);
  const borrowed = [borrowedImg('X', 'Door 0'), borrowedImg('Y', 'Door 2')];
  hangPictures(rooms, pool, borrowed);
  for (const image of [...pool, ...borrowed]) assert.ok(countOf(rooms, image.file) >= 1, image.file);
  assert.equal(new Set(filesIn(rooms)).size, 5);

  // Too few spots for everything: the own pictures win.
  const tight = [{ clusters: [['Door 0']], images: [SIX[0]], spots: far(3) }];
  hangPictures(tight, pool, borrowed);
  assert.deepEqual(filesIn(tight).sort(), pool.map((p) => p.file).sort());
});

test('borrowed pictures come before repeats', () => {
  // 10 rooms of 1 spot, 2 own pictures and 3 borrowed (one from a door
  // that isn't in this wing).
  const rooms = Array.from({ length: 10 }, (_, i) => ({ clusters: [[`Door ${i}`]], images: i === 0 ? [A] : [], spots: far(1) }));
  const borrowed = [borrowedImg('X', 'Door 4'), borrowedImg('Y', 'Elsewhere'), borrowedImg('Z', 'Door 7')];
  const order = recordOrder(rooms);
  hangPictures(rooms, [A, B], borrowed);
  // Every borrowed picture is first hung before any own picture is hung a
  // second time.
  const firstHang = (file) => order.findIndex(([, f]) => f === file);
  const secondHang = (file) => order.findIndex(([, f], k) => f === file && k > firstHang(file));
  const ownRepeats = [A, B].map((image) => secondHang(image.file));
  assert.ok(ownRepeats.every((k) => k >= 0), 'both own pictures repeat');
  for (const image of borrowed) {
    const first = firstHang(image.file);
    assert.ok(first >= 0, image.file);
    for (const repeat of ownRepeats) assert.ok(first < repeat, JSON.stringify(order));
  }
  const counts = [A, B, ...borrowed].map((image) => countOf(rooms, image.file));
  for (const c of counts) assert.ok(c >= 1 && c <= 4, String(counts));
  // Least used first, so no picture repeats while another is still unused.
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, String(counts));
  assert.equal(counts.reduce((a, b) => a + b), 10);

  // Never twice in one room.
  const big = makeRooms([[A], [], []]);
  hangPictures(big, [A], borrowed);
  for (const r of big) {
    const files = r.spots.map((s) => s.image?.file).filter(Boolean);
    assert.equal(new Set(files).size, files.length);
  }
});

test('other wings\' door pictures fill leftover spots', () => {
  const rooms = makeRooms([[A], [], []]);
  rooms.forEach((r, i) => { r.clusters = [[`Door ${i}`]]; });
  const borrowed = [borrowedImg('X', 'Far away'), borrowedImg('Y', 'Somewhere else')];
  hangPictures(rooms, [A], borrowed);
  for (const image of borrowed) assert.ok(countOf(rooms, image.file) >= 1, image.file);
  for (const spot of spotsWith(rooms, (image) => image.from)) assert.ok(canBorrow(spot));
});

test('empty borrowed leaves the golden results unchanged', () => {
  const small = makeRooms([[], [A], []]);
  hangPictures(small, [A, B], []);
  assert.deepEqual(hung(small), GOLDEN_SMALL);
  const ownOnly = makeRooms([[], [A], []]);
  hangPictures(ownOnly, [], []);
  assert.deepEqual(hung(ownOnly), GOLDEN_OWN_ONLY);
  const six = makeRooms([[SIX[0], SIX[1]], [], [SIX[4]]]);
  hangPictures(six, SIX, []);
  assert.deepEqual(hung(six), GOLDEN_SIX);
});

// ---------------------------------------------------------------------------
// The hallway's preview pictures.

test('previewOrder: different wings start with different far borrowed pictures', () => {
  // Two wings with no doors of their own, so every borrowed picture is far.
  const wing = { blocks: [{ type: 'text', links: [] }] };
  const borrowed = ['X', 'Y', 'Z'].map((n) => borrowedImg(n, 'Elsewhere ' + n));
  const first = previewOrder(wing, 0, [], borrowed);
  const second = previewOrder(wing, 1, [], borrowed);
  assert.equal(first.length, 3);
  assert.equal(second.length, 3);
  assert.notEqual(first[0].file, second[0].file);
});

test('previewOrder: the wing\'s own pictures still come first, each once', () => {
  const wing = { blocks: [{ type: 'text', links: ['Door'], images: [B] }] };
  const borrowed = [borrowedImg('Far', 'Elsewhere'), borrowedImg('Near', 'Door')];
  for (const wingIndex of [0, 1, 2]) {
    const order = previewOrder(wing, wingIndex, [A, B], borrowed);
    assert.equal(order[0], B);
    assert.deepEqual(order.slice(1).map((img) => img.file), ['File:A.jpg', 'File:Near.jpg', 'File:Far.jpg']);
  }
});

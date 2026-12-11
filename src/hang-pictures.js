// Decides which picture hangs in which spot of a wing's rooms. No 3D here:
// museum.js lays out the rooms and their spots, then calls hangPictures,
// then builds a picture wherever a spot got an image.

const MAX_REPEATS = 4; // most times one picture appears in one wing

// Can a borrowed picture (from a linked article) hang in this spot? Not in
// the spots that present a picture as the paragraph's own illustration: the
// display block's front and back (above its text) and a reading room's
// feature spot. Those stay for the article's own pictures.
export function canBorrow(spot) {
  if (spot.kind === 'feature') return false;
  return !(spot.kind === 'kiosk' && (spot.face === 'front' || spot.face === 'back'));
}

// Hangs pictures in every spot of a wing's rooms:
//  1. The wing's own pictures, in (or as near as possible to) the room of
//     the paragraph they belong to.
//  2. Keep enough spots free for the article's other pictures, so each of
//     them still appears once in the wing when there's room.
//  3. Borrowed pictures (the main pictures of linked articles) near the
//     door they came from: in that door's room, or the nearest room with a
//     free spot. Only in the spots left over after step 2.
//  4. The rest of the article's own pictures, once each.
//  5. Borrowed pictures not hung yet: first this wing's doors, then other
//     wings' doors.
//  6. Repeats, from own and borrowed pictures: least used first, at most
//     MAX_REPEATS times, as far apart as possible, never twice in one room.
// Borrowed pictures only go where canBorrow says so. With no borrowed
// pictures, steps 2, 3 and 5 do nothing.
export function hangPictures(rooms, pool, borrowed = []) {
  const uses = new Map(); // file -> { count, last room index }
  const used = (image) => uses.get(image.file) ?? { count: 0, last: -Infinity };
  const isBorrowed = new Set(borrowed);
  const allowed = (spot, image) => !spot.image && (!isBorrowed.has(image) || canBorrow(spot));
  const inRoom = (i, image) => rooms[i].spots.some((sp) => sp.image?.file === image.file);
  const hang = (i, spot, image) => {
    spot.image = image;
    const u = used(image);
    uses.set(image.file, { count: u.count + 1, last: i });
  };
  // Looks in room i first, then the nearest rooms on either side, for a
  // free spot that suits this picture, and hangs it there.
  const hangNear = (i, image) => {
    for (let d = 0; d < rooms.length * 2; d++) {
      const j = i + (d % 2 ? -(d + 1) / 2 : d / 2);
      const spot = rooms[j]?.spots.find((sp) => allowed(sp, image));
      if (spot && !inRoom(j, image)) {
        hang(j, spot, image);
        return;
      }
    }
  };
  // Visits the free spots level by level (every room's first spot, then
  // every room's second spot, ...), so pictures spread across the rooms.
  const eachFreeSpot = (visit) => {
    const levels = Math.max(...rooms.map((r) => r.spots.length));
    for (let level = 0; level < levels; level++) {
      rooms.forEach((room, i) => {
        const spot = room.spots[level];
        if (spot && !spot.image) visit(spot, i);
      });
    }
  };
  // Fills free spots, picking the best of these pictures for each one.
  const fill = (images, onlyUnused) => eachFreeSpot((spot, i) => {
    let best = null;
    let bestScore = null;
    images.forEach((image, k) => {
      const u = used(image);
      if (onlyUnused && u.count > 0) return;
      if (u.count >= MAX_REPEATS || inRoom(i, image) || !allowed(spot, image)) return;
      // Least used first, then the one seen longest ago; the rotation
      // keeps neighboring rooms from all picking the same ones.
      const score = [u.count, -Math.abs(i - u.last), (k - i * 7 + images.length * 1000) % images.length];
      if (!bestScore || compare(score, bestScore) < 0) {
        best = image;
        bestScore = score;
      }
    });
    if (best) hang(i, spot, best);
  });

  // 1. Own pictures near their paragraph.
  rooms.forEach((room, i) => {
    for (const image of room.images) hangNear(i, image);
  });

  // 2. Spots to keep for the article's other own pictures.
  const freeSpots = () => rooms.reduce((n, r) => n + r.spots.filter((sp) => !sp.image).length, 0);
  const reserve = Math.min(pool.filter((image) => used(image).count === 0).length, freeSpots());

  // 3. Borrowed pictures near their doors, in room order.
  // roomOf: each door's title -> the first room it's in (worked out once).
  const roomOf = new Map();
  rooms.forEach((room, i) => {
    for (const door of room.clusters.flat()) if (!roomOf.has(door)) roomOf.set(door, i);
  });
  const fromHere = borrowed.filter((image) => roomOf.has(image.from));
  rooms.forEach((room, i) => {
    for (const image of fromHere) {
      if (freeSpots() <= reserve) return;
      if (roomOf.get(image.from) === i && used(image).count === 0) hangNear(i, image);
    }
  });

  // 4. The rest of the own pictures, once each.
  if (pool.length) fill(pool, true);

  // 5. Borrowed pictures not hung yet: this wing's doors first, in order.
  const waiting = [...fromHere, ...borrowed.filter((image) => !fromHere.includes(image))];
  if (waiting.length) {
    eachFreeSpot((spot, i) => {
      const image = waiting.find((b) => used(b).count === 0 && allowed(spot, b));
      if (image) hang(i, spot, image);
    });
  }

  // 6. Repeats.
  const all = [...pool, ...borrowed];
  if (all.length) fill(all, false);
}

// The pictures for a wing's hallway, in the order they hang: the wing's own
// first, then others from the article, then borrowed pictures from this
// wing's doors, then other borrowed ones. Each picture only once. The
// article's other pictures and the other wings' borrowed ones start at a
// different place for each wing, so neighboring hallways don't all show
// the same ones.
export function previewOrder(section, wingIndex, pool, borrowed = []) {
  const own = section.blocks.flatMap((b) => b.images ?? []);
  const start = (wingIndex * 5) % Math.max(1, pool.length);
  const others = [...pool.slice(start), ...pool.slice(0, start)];
  const doors = new Set(section.blocks.flatMap((b) => b.links ?? []));
  const nearBorrowed = borrowed.filter((img) => doors.has(img.from));
  const farBorrowed = borrowed.filter((img) => !doors.has(img.from));
  const bStart = (wingIndex * 8) % Math.max(1, farBorrowed.length);
  const farRotated = [...farBorrowed.slice(bStart), ...farBorrowed.slice(0, bStart)];
  const ordered = [...own, ...others, ...nearBorrowed, ...farRotated];
  return [...new Map(ordered.map((img) => [img.file, img])).values()];
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

// Decides which picture hangs in which spot of a wing's rooms. No 3D here:
// museum.js lays out the rooms and their spots, then calls hangPictures,
// then builds a picture wherever a spot got an image.

const MAX_REPEATS = 4; // most times one picture appears in one wing

// Hangs pictures in every spot of a wing's rooms:
//  1. The wing's own pictures, in (or as near as possible to) the room of
//     the paragraph they belong to.
//  2. Then the rest of the article's pictures, spread out, so the wing is
//     full of art. A picture repeats in a wing only when the article runs
//     out of others, at most MAX_REPEATS times, as far apart as possible,
//     and never twice in one room.
export function hangPictures(rooms, pool) {
  const uses = new Map(); // file -> { count, last room index }
  const inRoom = (i, image) => rooms[i].spots.some((sp) => sp.image?.file === image.file);
  const hang = (i, spot, image) => {
    spot.image = image;
    const u = uses.get(image.file) ?? { count: 0, last: -Infinity };
    uses.set(image.file, { count: u.count + 1, last: i });
  };

  rooms.forEach((room, i) => {
    for (const image of room.images) {
      // This room first, then the nearest rooms on either side.
      for (let d = 0; d < rooms.length * 2; d++) {
        const j = i + (d % 2 ? -(d + 1) / 2 : d / 2);
        const spot = rooms[j]?.spots.find((sp) => !sp.image);
        if (spot && !inRoom(j, image)) {
          hang(j, spot, image);
          break;
        }
      }
    }
  });

  if (!pool.length) return;
  const levels = Math.max(...rooms.map((r) => r.spots.length));
  for (let level = 0; level < levels; level++) {
    rooms.forEach((room, i) => {
      const spot = room.spots[level];
      if (!spot || spot.image) return;
      let best = null;
      let bestScore = null;
      pool.forEach((image, k) => {
        const u = uses.get(image.file) ?? { count: 0, last: -Infinity };
        if (u.count >= MAX_REPEATS || inRoom(i, image)) return;
        // Least used first, then the one seen longest ago; the rotation
        // keeps neighboring rooms from all picking the same ones.
        const score = [u.count, -Math.abs(i - u.last), (k - i * 7 + pool.length * 1000) % pool.length];
        if (!bestScore || compare(score, bestScore) < 0) {
          best = image;
          bestScore = score;
        }
      });
      if (best) hang(i, spot, best);
    });
  }
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

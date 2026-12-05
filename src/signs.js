// The words on (and about) a wing's signs: how many subsections and rooms,
// and each subsection's size. Plain text only; museum.js draws the signs and
// reader.js shows the same lines when you aim at a sign or press E.

const CONT = ' (cont.)';

export function roomsText(n) {
  return `${n} room${n === 1 ? '' : 's'}`;
}

// aisles: the wing's aisles in order ({ name, rooms }). A long subsection is
// split into "Name" and "Name (cont.)" aisles; it's counted once here.
export function sectionSummary(aisles, sectionTitle) {
  const counts = new Map();
  for (const aisle of aisles) {
    const name = aisle.name.endsWith(CONT) ? aisle.name.slice(0, -CONT.length) : aisle.name;
    counts.set(name, (counts.get(name) ?? 0) + aisle.rooms.length);
  }
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  // One subsection with the wing's own name: just say how big it is.
  if (counts.size === 1 && counts.has(sectionTitle)) return { countLine: roomsText(total), rows: [] };
  const subs = `${counts.size} subsection${counts.size === 1 ? '' : 's'}`;
  return {
    countLine: `${subs} · ${roomsText(total)}`,
    rows: [...counts].map(([name, n]) => `${name} · ${roomsText(n)}`),
  };
}

// The count for one aisle's own sign. A "(cont.)" sign counts what's ahead.
export function aisleCountLine(aisle) {
  const n = aisle.rooms.length;
  return aisle.name.endsWith(CONT) ? `${n} more room${n === 1 ? '' : 's'}` : roomsText(n);
}

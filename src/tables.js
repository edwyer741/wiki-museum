// Turns a data table (Wikipedia's "wikitable") into one block for the museum:
// each row gets at most one door, to the first link in that row. On a list of
// Olympic champions that's the athlete; the nation and sport links in the
// same row don't become doors.
//
// The rule, kept exactly the same in tools/linkmap/wikitext.js so the race
// map agrees with the museum:
//   - Rows with only header cells (column titles) get no door.
//   - The row's first link decides. If it can't be a door (a red link, a
//     link to this article, or one that already has a door in this section),
//     the row gets none: it never falls back to a later link, because the map
//     can't tell which link would come next.
//   - Tables inside a cell are ignored.
//
// The block reads row by row: one line per row, its cells joined with " · ".

const clean = (s) => s.replace(/\s+/g, ' ').trim();

// The table's own rows and cells, not those of a table nested inside a cell.
const ownRows = (table) => [...table.querySelectorAll('tr')].filter((tr) => tr.closest('table') === table);
const cellsOf = (tr) => [...tr.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH');

// The row's first wiki link: red links and links to this article count too
// (they block the row), files, flag pictures and other wikis don't.
function firstLink(cells, linkTarget) {
  for (const cell of cells) {
    for (const a of cell.querySelectorAll('a')) {
      if (a.closest('table') !== cell.closest('table')) continue; // nested table
      if (a.querySelector('img') && !a.textContent.trim()) continue; // a picture
      if (a.classList.contains('new') || a.classList.contains('mw-selflink') || linkTarget(a)) return a;
    }
  }
  return null;
}

// A cell's text as segments, with the door (if it's in this cell) as a link.
function cellSegments(cell, door, title) {
  const out = [];
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) out.push({ text: child.textContent });
      else if (child.tagName === 'BR') out.push({ text: ' ' });
      else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'TABLE') {
        if (child === door && title) out.push({ text: child.textContent, link: title });
        else walk(child);
      }
    }
  };
  walk(cell);
  const tidy = out.map((s) => ({ ...s, text: s.text.replace(/\s+/g, ' ') }));
  if (tidy.length) {
    tidy[0].text = tidy[0].text.trimStart();
    tidy.at(-1).text = tidy.at(-1).text.trimEnd();
  }
  return tidy.filter((s) => s.text !== '');
}

export function tableBlock(table, seen, linkTarget) {
  const segments = [];
  const lines = [];
  const doors = [];
  let dataRows = 0;
  for (const tr of ownRows(table)) {
    const cells = cellsOf(tr);
    // Header rows (column titles) are kept for reading, but get no door.
    const header = !cells.some((c) => c.tagName === 'TD');
    if (!header) dataRows++;
    const a = header ? null : firstLink(cells, linkTarget);
    const target = a && linkTarget(a);
    const door = target && !seen.has(target) ? target : null;
    if (door) {
      seen.add(door);
      doors.push(door);
    }
    const parts = cells.map((c) => cellSegments(c, a, door)).filter((p) => p.length);
    if (!parts.length) continue;
    if (segments.length) segments.push({ text: '\n' });
    parts.forEach((p, i) => {
      if (i) segments.push({ text: ' · ' });
      segments.push(...p);
    });
    lines.push(parts.map((p) => p.map((s) => s.text).join('')).join(' · '));
  }
  if (!dataRows) return null;
  const caption = table.querySelector(':scope > caption');
  return {
    type: 'text',
    table: true,
    caption: caption ? clean(caption.textContent) || null : null,
    text: lines.join(' '),
    segments,
    clusters: doors.length ? [doors] : [],
    links: doors,
  };
}

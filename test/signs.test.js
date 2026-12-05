import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomsText, sectionSummary, aisleCountLine } from '../src/signs.js';

const a = (name, n) => ({ name, rooms: Array(n).fill({}) });

test('rooms text', () => {
  assert.equal(roomsText(1), '1 room');
  assert.equal(roomsText(3), '3 rooms');
});
test('summary lists subsections with merged continuations', () => {
  assert.deepEqual(
    sectionSummary([a('Cultivation', 3), a('Harvesting', 2), a('Harvesting (cont.)', 2), a('Pests', 1)], 'Cultivation and harvesting'),
    { countLine: '3 subsections · 8 rooms', rows: ['Cultivation · 3 rooms', 'Harvesting · 4 rooms', 'Pests · 1 room'] },
  );
});
test('a wing that is one subsection with its own name just gives its size', () => {
  assert.deepEqual(sectionSummary([a('History', 4), a('History (cont.)', 3)], 'History'), { countLine: '7 rooms', rows: [] });
});
test('one subsection with another name', () => {
  assert.deepEqual(sectionSummary([a('Origins', 2)], 'History'), { countLine: '1 subsection · 2 rooms', rows: ['Origins · 2 rooms'] });
});
test('many subsections are all listed (the board shortens, E does not)', () => {
  const rows = sectionSummary(Array.from({ length: 10 }, (_, i) => a(`S${i}`, 1)), 'X').rows;
  assert.equal(rows.length, 10);
});
test('continuation signs count what is ahead', () => {
  assert.equal(aisleCountLine(a('Harvesting', 2)), '2 rooms');
  assert.equal(aisleCountLine(a('Harvesting (cont.)', 1)), '1 more room');
  assert.equal(aisleCountLine(a('Harvesting (cont.)', 3)), '3 more rooms');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupBlocks } from '../src/aisle-groups.js';

const p1 = { type: 'text', text: 'one' };
const p2 = { type: 'text', text: 'two' };
const tbl = (caption = null) => ({ type: 'text', table: true, caption });
const heading = (text) => ({ type: 'heading', text });

test('a table gets its own aisle', () => {
  const t = tbl();
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [p1, t, p2] }), [
    { name: 'Medals', blocks: [p1] },
    { name: 'Medals: table', blocks: [t] },
    { name: 'Medals (cont.)', blocks: [p2] },
  ]);
});

test('a caption names the aisle', () => {
  const t = tbl('Most golds');
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [t] }), [{ name: 'Most golds', blocks: [t] }]);
});

test('subheadings still split aisles', () => {
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [p1, heading('Sub'), p2] }), [
    { name: 'Medals', blocks: [p1] },
    { name: 'Sub', blocks: [p2] },
  ]);
});

test('a table under a subheading', () => {
  const t = tbl();
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [heading('Sub'), t] }), [{ name: 'Sub: table', blocks: [t] }]);
});

test('two tables without captions get numbered names', () => {
  const a = tbl();
  const b = tbl();
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [a, b] }).map((g) => g.name), ['Medals: table', 'Medals: table 2']);
});

test('paragraphs after an opening table are not "(cont.)"', () => {
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [tbl(), p1] }).map((g) => g.name), ['Medals: table', 'Medals']);
});

test('never "(cont.) (cont.)"', () => {
  assert.deepEqual(groupBlocks({ title: 'Medals', blocks: [p1, tbl(), p2, tbl(), p1] }).map((g) => g.name),
    ['Medals', 'Medals: table', 'Medals (cont.)', 'Medals: table 2', 'Medals (cont.)']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { Reader } = await import('../src/reader.js');

const camera = { updateMatrixWorld() {} };
const reader = new Reader(camera, { locked: true });
const text = (sel) => document.querySelector(sel).textContent;
const paragraphs = () => [...document.querySelectorAll('.reader-body p')].map((p) => p.textContent);

test('sign E shows the counts and every subsection', () => {
  reader.open({ kind: 'sign', kicker: 'Wing 4', title: 'Cultivation and harvesting', hover: '3 subsections · 6 rooms', lines: ['3 subsections · 6 rooms', 'Cultivation · 3 rooms', 'Harvesting · 2 rooms', 'Pests · 1 room'] });
  assert.equal(text('.reader-kicker'), 'Wing 4');
  assert.equal(text('#reader h2'), 'Cultivation and harvesting');
  assert.deepEqual(paragraphs(), ['3 subsections · 6 rooms', 'Cultivation · 3 rooms', 'Harvesting · 2 rooms', 'Pests · 1 room']);
});
test('aiming at a rotunda sign shows the counts and offers the list', () => {
  reader.showTarget({ kind: 'sign', kicker: 'Wing 4', title: 'Cultivation and harvesting', hover: '3 subsections · 6 rooms', lines: ['3 subsections · 6 rooms', 'Cultivation · 3 rooms'] });
  assert.equal(text('.target-action'), '3 subsections · 6 rooms · [E] see the list');
});
test('aiming at a subsection sign shows its section and rooms', () => {
  reader.showTarget({ kind: 'sign', kicker: '4. Cultivation and harvesting', title: 'Harvesting', hover: '2 rooms', lines: ['2 rooms'] });
  assert.equal(text('.target-kicker'), '4. Cultivation and harvesting');
  assert.equal(text('.target-title'), 'Harvesting');
  assert.equal(text('.target-action'), '2 rooms');
});
test('back door E shows the sentence you came in by, this article highlighted', () => {
  reader.open({ kind: 'door', back: true, title: 'Tea', here: 'Sri Lanka', block: { segments: [{ text: 'Grown in ' }, { text: 'Sri Lanka', link: 'Sri Lanka' }, { text: '.' }] } });
  assert.equal(text('.reader-kicker'), 'Back door');
  assert.equal(text('#reader h2'), 'Tea');
  assert.equal(document.querySelector('.reader-body .link.current').textContent, 'Sri Lanka');
});
test('back door from an old save without the sentence', () => {
  reader.open({ kind: 'door', back: true, title: 'Tea', here: 'Sri Lanka' });
  assert.deepEqual(paragraphs(), ['Walk through to go back to Tea.']);
});
test('aiming at a back door offers E', () => {
  reader.showTarget({ kind: 'door', back: true, title: 'Tea', here: 'Sri Lanka' });
  assert.equal(text('.target-action'), '[E] see where you came in');
});
test('portal E says where you come out', () => {
  reader.open({ kind: 'portal', title: 'Rotunda', section: '4. Cultivation and harvesting' });
  assert.equal(text('.reader-kicker'), 'Portal');
  assert.deepEqual(paragraphs(), ["You'll come out in front of the 4. Cultivation and harvesting doorway."]);
});
test('aiming at a portal offers E', () => {
  reader.showTarget({ kind: 'portal', title: 'Rotunda', section: '4. Cultivation and harvesting' });
  assert.equal(text('.target-action'), '[E] see where this leads');
});
test('a door still shows its own sentence with its target highlighted', () => {
  reader.open({ kind: 'door', title: 'Sri Lanka', section: 'History', block: { segments: [{ text: 'Grown in ' }, { text: 'Sri Lanka', link: 'Sri Lanka' }] } });
  assert.equal(document.querySelector('.reader-body .link.current').textContent, 'Sri Lanka');
});

test('opening and closing report once', () => {
  reader.close();
  let opened = 0;
  let closed = 0;
  reader.onOpen = () => opened++;
  reader.onClose = () => closed++;
  reader.open({ kind: 'sign', kicker: 'Wing 1', title: 'History', hover: '1 room', lines: ['1 room'] });
  assert.equal(opened, 1);
  reader.close();
  assert.equal(closed, 1);
  reader.close();
  assert.equal(closed, 1);
});

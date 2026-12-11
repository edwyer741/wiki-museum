import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { resultRows, showResults, hideResults } = await import('../src/room-results.js');

const P = (id, name, extra = {}) => ({ id, name, host: false, inRace: true, status: 'racing', article: null, trips: 0, time: null, ...extra });
const snap = (players) => ({ race: { start: 'Tea', goal: 'Coffee' }, players });

test('results: order and wording', () => {
  const s = snap([
    P(1, 'Ann', { status: 'finished', time: 300000, trips: 4 }),
    P(2, 'me'),
    P(3, 'Sam', { status: 'finished', time: 252000, trips: 3 }),
    P(4, 'Riley', { status: 'gave up', trips: 2 }),
    P(5, 'Max', { status: 'left' }),
    P(6, 'Lee', { inRace: false, status: 'waiting' }),
  ]);
  const rows = resultRows(s, 2);
  assert.deepEqual(rows.map((r) => [r.place, r.name, r.detail]), [
    ['1.', 'Sam', '4:12 · 3 trips'],
    ['2.', 'Ann', '5:00 · 4 trips'],
    ['–', 'me (you)', 'racing'],
    ['–', 'Riley', 'gave up · 2 trips'],
    ['–', 'Max', 'left'],
  ]);
});

test('results: equal times share a place', () => {
  const s = snap([
    P(1, 'A', { status: 'finished', time: 60000, trips: 1 }),
    P(2, 'B', { status: 'finished', time: 70000, trips: 1 }),
    P(3, 'C', { status: 'finished', time: 60000, trips: 1 }),
  ]);
  assert.deepEqual(resultRows(s, 9).map((r) => [r.place, r.name]), [['1.', 'A'], ['1.', 'C'], ['3.', 'B']]);
});

test('results: names stay text', () => {
  const evil = '<img src=x onerror=alert(1)>';
  showResults(resultRows(snap([P(1, evil)]), 9));
  const box = document.getElementById('room-results');
  assert.equal(box.querySelector('img'), null);
  assert.ok(box.textContent.includes(evil));
  assert.equal(box.classList.contains('hidden'), false);
  assert.equal(box.querySelectorAll('li').length, 1);
  assert.equal(box.querySelectorAll('li > span').length, 3);
  hideResults();
  assert.equal(box.classList.contains('hidden'), true);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document, Event } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
globalThis.fetch = async (url) => {
  const q = new URL(url, 'http://x/').searchParams;
  const body = { start: q.get('start'), goal: q.get('goal'), connected: true, trips: 2, routes: 5, level: 'easy', route: [q.get('start'), 'Milk', q.get('goal')] };
  return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body };
};
const { showSetup } = await import('../src/setup.js');

test('editing a title switches Start race off until the new pair is measured', async () => {
  let started = null;
  showSetup({ race: { start: 'Tea', goal: 'Coffee' }, info: { dumpDate: null }, onStart: (r) => (started = r) });
  await new Promise((r) => setTimeout(r, 20));
  const startBtn = document.getElementById('start-race');
  assert.equal(startBtn.disabled, false);
  const goal = document.getElementById('goal-input');
  goal.value = 'Cocoa';
  goal.dispatchEvent(new Event('input'));
  assert.equal(startBtn.disabled, true);
  assert.equal(document.getElementById('copy-link').disabled, true);
  startBtn.dispatchEvent(new Event('click'));
  assert.equal(started, null); // never the old Tea → Coffee race
});

test('start and goal the same: no "don\'t connect" line', async () => {
  const { statsLine } = await import('../src/setup.js');
  assert.equal(statsLine({ start: 'Tea', goal: 'Tea', connected: false }), '');
});

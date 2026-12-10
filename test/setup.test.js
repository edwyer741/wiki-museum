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

const daily = { day: '2026-12-09', start: 'Tea', goal: 'Coffee', level: 'easy', trips: 2, routes: 5, route: ['Tea', 'Milk', 'Coffee'] };

test('in a race night the daily button fills the pair in instead of starting', () => {
  let started = null;
  const picked = [];
  showSetup({ race: null, info: { dumpDate: null }, daily, onStart: (r) => (started = r), room: { onPick: (r) => picked.push(r) } });
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  assert.equal(started, null);
  assert.equal(document.getElementById('start-input').value, 'Tea');
  assert.equal(document.getElementById('goal-input').value, 'Coffee');
  assert.deepEqual(picked, [daily]);
  const startBtn = document.getElementById('start-race');
  assert.equal(startBtn.disabled, false);
  assert.equal(startBtn.textContent, 'Start race for everyone');
  assert.equal(document.getElementById('play-daily').textContent, "Use today's race");
});

test('in a race night a rated pair is offered to the room', async () => {
  const picked = [];
  showSetup({ race: { start: 'Tea', goal: 'Cocoa' }, info: { dumpDate: null }, onStart() {}, room: { onPick: (r) => picked.push(r) } });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(picked.length, 1);
  assert.equal(picked[0].start, 'Tea');
  assert.equal(picked[0].goal, 'Cocoa');
  assert.equal(picked[0].trips, 2);
});

test('solo setup is unchanged', () => {
  let started = null;
  showSetup({ race: null, info: { dumpDate: null }, daily, onStart: (r) => (started = r) });
  assert.equal(document.getElementById('play-daily').textContent, "Play today's race");
  assert.equal(document.getElementById('start-race').textContent, 'Start race');
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  assert.equal(started, daily);
});

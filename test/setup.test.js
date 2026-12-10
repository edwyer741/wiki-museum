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

test('after "Use today\'s race", retyping the earlier title is looked up and rated again', async () => {
  const plain = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('lookup')) {
      const title = new URL(url, 'http://x/').searchParams.get('title');
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ title }) };
    }
    return plain(url);
  };
  try {
    const wait = () => new Promise((r) => setTimeout(r, 20));
    const picked = [];
    const other = { ...daily, start: 'Milk', goal: 'Bread', route: ['Milk', 'Bread'] };
    showSetup({ race: null, info: { dumpDate: null }, daily: other, onStart() {}, room: { onPick: (r) => picked.push(r) } });
    const start = document.getElementById('start-input');
    const goal = document.getElementById('goal-input');
    for (const [input, text] of [[start, 'Tea'], [goal, 'Coffee']]) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      await wait();
    }
    assert.equal(picked.at(-1).start, 'Tea');
    document.getElementById('play-daily').dispatchEvent(new Event('click'));
    assert.equal(picked.at(-1), other);
    start.value = 'Tea';
    start.dispatchEvent(new Event('input'));
    start.dispatchEvent(new Event('change'));
    await wait();
    assert.equal(picked.at(-1).start, 'Tea'); // rated again, not left on the daily pair
    assert.equal(picked.at(-1).goal, 'Bread');
    assert.equal(document.getElementById('start-race').disabled, false);
  } finally {
    globalThis.fetch = plain;
  }
});

const json = (body) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body });
const wait = () => new Promise((r) => setTimeout(r, 20));

test('in a race night, Start race for everyone starts the daily pair after it is filled in', () => {
  let started = null;
  showSetup({ race: null, info: { dumpDate: null }, daily, onStart: (r) => (started = r), room: { onPick() {} } });
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  document.getElementById('start-race').dispatchEvent(new Event('click'));
  assert.equal(started, daily);
});

test('after a random roll, retyping the earlier title is looked up and rated again', async () => {
  const plain = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url, 'http://x/');
    if (u.pathname.endsWith('/lookup')) return json({ title: u.searchParams.get('title') });
    if (u.pathname.endsWith('/random')) return json({ start: 'Tea', goal: 'Cocoa', connected: true, exact: true, trips: 3, routes: 4, level: 'easy' });
    return plain(url);
  };
  try {
    const picked = [];
    showSetup({ race: null, info: { dumpDate: null }, onStart() {}, room: { onPick: (r) => picked.push(r) } });
    const start = document.getElementById('start-input');
    const goal = document.getElementById('goal-input');
    for (const [input, text] of [[start, 'Tea'], [goal, 'Coffee']]) {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      await wait();
    }
    document.querySelector('.dice[data-side="goal"]').dispatchEvent(new Event('click'));
    await wait();
    assert.equal(goal.value, 'Cocoa');
    goal.value = 'Coffee';
    goal.dispatchEvent(new Event('input'));
    goal.dispatchEvent(new Event('change'));
    await wait();
    assert.equal(picked.at(-1).goal, 'Coffee');
    assert.equal(document.getElementById('start-race').disabled, false);
  } finally {
    globalThis.fetch = plain;
  }
});

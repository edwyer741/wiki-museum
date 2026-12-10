import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

// Its own file: a fresh page, so no handlers from other showSetup calls are left on the inputs.
const { document, Event } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const json = (body) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body });
const wait = () => new Promise((r) => setTimeout(r, 20));
const daily = { day: '2026-12-09', start: 'Tea', goal: 'Coffee', level: 'easy', trips: 2, routes: 5, route: ['Tea', 'Milk', 'Coffee'] };
const { showSetup } = await import('../src/setup.js');

test('a title lookup still in flight when today\'s race is filled in cannot overwrite it', async () => {
  const plain = async () => { throw new Error('unexpected'); };
  let release;
  const held = new Promise((r) => (release = r));
  globalThis.fetch = async (url) => {
    const u = new URL(url, 'http://x/');
    if (u.pathname.endsWith('/lookup')) { await held; return json({ title: u.searchParams.get('title') }); }
    return plain(url);
  };
  try {
    const picked = [];
    const other = { ...daily, start: 'Milk', goal: 'Bread', route: ['Milk', 'Bread'] };
    showSetup({ race: null, info: { dumpDate: null }, daily: other, onStart() {}, room: { onPick: (r) => picked.push(r) } });
    const start = document.getElementById('start-input');
    start.value = 'Soup';
    start.dispatchEvent(new Event('change')); // lookup now held open
    document.getElementById('play-daily').dispatchEvent(new Event('click'));
    release();
    await wait();
    assert.equal(start.value, 'Milk');
    assert.equal(document.getElementById('goal-input').value, 'Bread');
    assert.equal(picked.at(-1), other);
  } finally {
    globalThis.fetch = plain;
  }
});

test("a pair the room refused: a note, and Start stays off until a later offer succeeds", async () => {
  const plain = async () => { throw new Error('unexpected'); };
  globalThis.fetch = plain;
  const answers = [];
  const picked = [];
  // onPick answers true when the room took the pair, false when it didn't.
  const onPick = (r) => { picked.push(r); return new Promise((res) => answers.push(res)); };
  showSetup({ race: null, info: { dumpDate: null }, daily, onStart() {}, room: { onPick } });
  const startBtn = document.getElementById('start-race');
  const note = document.getElementById('setup-note');
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  assert.equal(picked.length, 1);
  answers[0](false);
  await wait();
  assert.equal(note.textContent, "Couldn't offer this race to the room.");
  assert.equal(note.classList.contains('hidden'), false);
  assert.equal(startBtn.disabled, true);
  // offered again: Start stays off while the room hasn't said yes
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  assert.equal(picked.length, 2);
  assert.equal(startBtn.disabled, true);
  answers[1](true);
  await wait();
  assert.equal(startBtn.disabled, false);
  assert.equal(note.textContent, '');
});

test('an older offer answering late does not decide for the newer one', async () => {
  const answers = [];
  const onPick = () => new Promise((res) => answers.push(res));
  showSetup({ race: null, info: { dumpDate: null }, daily, onStart() {}, room: { onPick } });
  const startBtn = document.getElementById('start-race');
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  document.getElementById('play-daily').dispatchEvent(new Event('click'));
  answers[1](true);
  answers[0](false);
  await wait();
  assert.equal(startBtn.disabled, false);
});

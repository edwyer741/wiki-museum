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

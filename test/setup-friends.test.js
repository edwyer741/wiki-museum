// Its own file: the friends' view hides parts of the page for good.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { showSetup } = await import('../src/setup.js');

test('a hand-made link with the same start and goal can\'t be started', () => {
  showSetup({ race: { start: 'Tea', goal: 'Tea' }, info: null, onStart: () => {} });
  assert.equal(document.getElementById('start-race').disabled, true);
  assert.equal(document.getElementById('setup-note').textContent, 'Start and goal are the same article.');
});

const daily = { start: 'Octopus', goal: 'Great Wall of China', trips: 3, routes: 40, level: 'medium', route: [], day: 'Wednesday' };

test("the daily box shows today's pair and plays it", () => {
  let started = null;
  showSetup({ race: null, info: null, daily, onStart: (r) => (started = r) });
  const box = document.getElementById('daily');
  assert.equal(box.classList.contains('hidden'), false);
  assert.equal(box.querySelector('.daily-title').textContent, "Today's race · Wednesday · Medium");
  assert.equal(box.querySelector('.daily-pair').textContent, 'Octopus → Great Wall of China');
  document.getElementById('play-daily').click();
  assert.equal(started, daily);
  assert.equal(document.getElementById('setup-note').textContent, "Making your own race needs the host's PC.");
});

test('no pair for today: no box, the old note', () => {
  showSetup({ race: null, info: null, daily: null, onStart: () => {} });
  assert.equal(document.getElementById('daily').classList.contains('hidden'), true);
  assert.match(document.getElementById('setup-note').textContent, /Ask the host for a race link/);
});

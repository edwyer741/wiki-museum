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

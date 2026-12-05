import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentTitle } from '../src/wiki.js';

test('current title follows a redirect', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ query: { redirects: [{ from: 'Octopi', to: 'Octopus' }], pages: [{ title: 'Octopus' }] } }) });
  assert.equal(await currentTitle('Octopi'), 'Octopus');
});
test('current title of a page that is not a redirect', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ query: { pages: [{ title: 'Tea' }] } }) });
  assert.equal(await currentTitle('Tea'), 'Tea');
});
test('current title falls back to the title on any error', async () => {
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await currentTitle('Octopi'), 'Octopi');
});

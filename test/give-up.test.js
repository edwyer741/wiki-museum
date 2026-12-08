import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routesFromHere } from '../src/give-up.js';

const later = (ms, value) => new Promise((r) => setTimeout(() => r(value), ms));
const answer = { connected: true, trips: 2, examples: [['Milk', 'Whey', 'Coffee']] };
const reply = (body) => ({ ok: true, json: () => Promise.resolve(body) });

test('routes from the server', async () => {
  const asked = [];
  const found = await routesFromHere('Milk', 'Coffee', {
    findServer: async () => ({}),
    fetch: async (url) => { asked.push(url); return reply(answer); },
  });
  assert.deepEqual(found, answer);
  assert.match(asked[0], /examples=3/);
});

test('no server: no routes', async () => {
  const found = await routesFromHere('Milk', 'Coffee', { findServer: async () => null, fetch: () => assert.fail('no request') });
  assert.equal(found, null);
});

test('one deadline for finding the server and asking it', async () => {
  // A slow server: each step alone is under the wait, together they're over.
  const t0 = Date.now();
  const found = await routesFromHere('Milk', 'Coffee', {
    findServer: () => later(120, {}),
    fetch: () => later(120, reply(answer)),
    wait: 150,
  });
  assert.equal(found, null);
  assert.ok(Date.now() - t0 < 220, 'gave up at the deadline');
});

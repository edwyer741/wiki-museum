import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tripsText, routeHeading, enterLabel, leavePrompt } from '../src/screens.js';

const run = (extra) => ({ race: { start: 'Tea', goal: 'Coffee' }, startedAt: 1000, trips: [], finished: null, ...extra });

test('tripsText', () => {
  assert.equal(tripsText(0), '0 trips');
  assert.equal(tripsText(1), '1 trip');
  assert.equal(tripsText(4), '4 trips');
});

test('routeHeading counts trips in a race', () => {
  assert.equal(routeHeading(run({ trips: [{}, {}, {}, {}] })), 'Your route · 4 trips');
  assert.equal(routeHeading(run({ trips: [{}] })), 'Your route · 1 trip');
});

test('routeHeading outside a race', () => {
  assert.equal(routeHeading(null), 'Your path');
  assert.equal(routeHeading(run({ finished: 5000 })), 'Your path');
});

test('enterLabel', () => {
  assert.equal(enterLabel(null), 'CLICK TO ENTER');
  assert.equal(enterLabel(run({ startedAt: null })), 'CLICK TO ENTER');
  assert.equal(enterLabel(run()), 'CLICK TO RESUME');
  assert.equal(enterLabel(run({ finished: 5000 })), 'CLICK TO ENTER');
});

test('leavePrompt', () => {
  assert.equal(leavePrompt(null), null);
  assert.deepEqual(leavePrompt(run({ startedAt: null })), { title: 'Leave this race?', line: "You haven't started yet." });
  assert.deepEqual(leavePrompt(run()), { title: 'Leave this race?', line: 'Your time and route will be lost.' });
});

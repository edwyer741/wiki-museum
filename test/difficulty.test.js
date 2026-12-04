import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, levelDistance } from '../tools/race-server/difficulty.js';

const rules = { levels: [
  { level: 'easy', maxTrips: 2, minRoutes: 3 },
  { level: 'medium', maxTrips: 3, minRoutes: 10 },
  { level: 'hard', maxTrips: 4, minRoutes: 6 },
] };

test('easy', () => assert.equal(classify(2, 5, rules), 'easy'));
test('medium', () => assert.equal(classify(3, 40, rules), 'medium'));
test('hard', () => assert.equal(classify(4, 6, rules), 'hard'));
test('extreme when long', () => assert.equal(classify(7, 5000, rules), 'extreme'));
test('a single route is always extreme', () => assert.equal(classify(2, 1, rules), 'extreme'));
test('level distance', () => {
  assert.equal(levelDistance('easy', 'hard'), 2);
  assert.equal(levelDistance('extreme', 'extreme'), 0);
});
test('a direct link is not extreme', () => assert.equal(classify(1, 1, rules), 'easy'));

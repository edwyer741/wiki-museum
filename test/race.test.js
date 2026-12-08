import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readRaceLink, makeRaceLink, newRun, beginTimer, recordTrip, elapsed, isGoal,
  formatTime, saveState, loadState, spotIsClear, ONLINE_URL, giveUp,
} from '../src/race.js';

const race = { start: 'AT&T', goal: 'Who? (album)', trips: 3, routes: 12, level: 'medium', route: ['AT&T', 'Phone', 'Who? (album)'] };

test('race link round trip', () => {
  const link = makeRaceLink(race);
  assert.ok(link.startsWith(ONLINE_URL + '?'));
  assert.deepEqual(readRaceLink(new URL(link).searchParams), race);
});
test('race link needs a start and a goal', () => {
  assert.equal(readRaceLink(new URLSearchParams('start=Tea')), null);
  assert.equal(readRaceLink(new URLSearchParams('article=Tea')), null);
});
test('race link without stats still works', () => {
  assert.deepEqual(readRaceLink(new URLSearchParams('start=Tea&goal=Coffee')), { start: 'Tea', goal: 'Coffee', trips: null, routes: null, level: null, route: [] });
});
test('timer starts once', () => {
  const run = newRun(race);
  assert.equal(elapsed(run, 5000), 0);
  beginTimer(run, 1000);
  beginTimer(run, 3000);
  assert.equal(elapsed(run, 5000), 4000);
});
test('back trips count', () => {
  const run = newRun(race);
  recordTrip(run, 'Phone', false);
  recordTrip(run, 'AT&T', true);
  assert.deepEqual(run.trips, [{ title: 'Phone', back: false }, { title: 'AT&T', back: true }]);
});
test('goal check uses the real title', () => {
  const run = newRun({ ...race, goal: 'Octopus' });
  assert.equal(isGoal(run, 'Octopus'), true);
  assert.equal(isGoal(run, 'Octopi'), false);
});
test('finished run stops the clock', () => {
  const run = newRun(race);
  beginTimer(run, 1000);
  run.finished = 8000;
  assert.equal(elapsed(run, 99999), 7000);
});
test('formatTime', () => {
  assert.equal(formatTime(83000), '1:23');
  assert.equal(formatTime(3723000), '62:03');
  assert.equal(formatTime(0), '0:00');
});
test('save and load', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const state = { run: newRun(race), path: [{ title: 'AT&T', door: null }], spot: { article: 'AT&T', x: 1.5, z: -2, yaw: 0.3, section: '2. History' } };
  saveState(storage, state);
  assert.deepEqual(loadState(storage), state);
  storage.setItem('wikiMuseum.save', '{not json');
  assert.equal(loadState(storage), null);
});
test('spotIsClear', () => {
  const walls = [{ ax: 0, az: 0, bx: 10, bz: 0, r: 0 }];
  assert.equal(spotIsClear(walls, 5, 0.1), false);
  assert.equal(spotIsClear(walls, 5, 1), true);
});

import { lineIsClear } from '../src/race.js';

test('line of sight: a wall between two spots blocks it', () => {
  const wall = [{ ax: 0, az: -5, bx: 0, bz: 5 }];
  assert.equal(lineIsClear(wall, -2, 0, 2, 0), false);
  assert.equal(lineIsClear(wall, 1, 0, 3, 0), true);
  assert.equal(lineIsClear(wall, -2, 6, 2, 6), true); // goes round the end
});
test('line of sight: a round pillar blocks it', () => {
  const pillar = [{ ax: 0, az: 0, bx: 0, bz: 0, r: 0.5 }];
  assert.equal(lineIsClear(pillar, -2, 0.2, 2, 0.2), false);
  assert.equal(lineIsClear(pillar, -2, 1, 2, 1), true);
});

test('a goal renamed on Wikipedia since the map was built still counts', () => {
  assert.equal(isGoal({ race: { goal: 'Old name' }, goalNow: 'New name' }, 'New name'), true);
  assert.equal(isGoal({ race: { goal: 'Old name' }, goalNow: 'New name' }, 'Old name'), true);
  assert.equal(isGoal({ race: { goal: 'A' }, goalNow: null }, 'B'), false);
});

test('the race link hides its route', () => {
  const link = makeRaceLink(race);
  assert.ok(!decodeURIComponent(link).includes('Phone'));
  assert.ok(!new URL(link).searchParams.has('route'));
  assert.deepEqual(readRaceLink(new URL(link).searchParams).route, race.route);
});
test('old race links with a readable route still work', () => {
  assert.deepEqual(readRaceLink(new URLSearchParams('start=Tea&goal=Coffee&route=Tea|Sri Lanka|Coffee')).route, ['Tea', 'Sri Lanka', 'Coffee']);
});
test('a damaged hidden route is ignored', () => {
  assert.deepEqual(readRaceLink(new URLSearchParams('start=Tea&goal=Coffee&w=%%%')).route, []);
});

test('giving up ends the race where you are', () => {
  const run = newRun(race);
  beginTimer(run, 1000);
  giveUp(run, 'Phone', 5000);
  assert.equal(run.finished, 5000);
  assert.deepEqual(run.gaveUp, { at: 'Phone', routes: null, trips: null });
});
test('a give-up survives a refresh', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const run = newRun(race);
  beginTimer(run, 1000);
  giveUp(run, 'Phone', 5000);
  run.gaveUp.routes = [['Phone', 'X', 'Who? (album)']];
  run.gaveUp.trips = 2;
  const state = { run, path: [], spot: { article: 'Phone', x: 0, z: 0, yaw: 0, section: null } };
  saveState(storage, state);
  assert.deepEqual(loadState(storage), state);
});

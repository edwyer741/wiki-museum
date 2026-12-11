import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bonusText, tripsText, routeHeading, enterLabel, leavePrompt, giveUpPrompt, shownRoutes, giveUpShown } from '../src/screens.js';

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

// The results screen's shortest routes.
const teaRace = () => ({ start: 'Tea', goal: 'Coffee', trips: 2, route: ['Tea', 'Sri Lanka', 'Coffee'] });
test('give-up routes from where you stopped', () => {
  const r = { race: teaRace(), gaveUp: { at: 'Milk', routes: [['Milk', 'Cafe', 'Coffee'], ['Milk', 'Latte', 'Coffee']], trips: 2 } };
  assert.deepEqual(shownRoutes(r), { heading: 'Shortest routes from Milk', line: 'Shortest possible from here: 2 trips', routes: r.gaveUp.routes });
  r.gaveUp.routes = [r.gaveUp.routes[0]];
  assert.equal(shownRoutes(r).heading, 'Shortest route from Milk');
});
test('give-up without the server shows the start route, labeled', () => {
  const r = { race: teaRace(), gaveUp: { at: 'Milk', routes: null, trips: null } };
  assert.deepEqual(shownRoutes(r), { heading: 'One shortest route, from the start (Tea)', line: 'Shortest possible from the start: 2 trips', routes: [['Tea', 'Sri Lanka', 'Coffee']] });
});
test('give-up from a link with no stats shows no route', () => {
  const r = { race: { start: 'Tea', goal: 'Coffee', trips: null, route: [] }, gaveUp: { at: 'Milk', routes: null, trips: null } };
  assert.deepEqual(shownRoutes(r), { heading: 'One shortest route, from the start (Tea)', line: '', routes: [] });
});
test('a won race shows its route as before', () => {
  assert.deepEqual(shownRoutes({ race: teaRace() }), { heading: 'One shortest route', line: 'Shortest possible: 2 trips', routes: [['Tea', 'Sri Lanka', 'Coffee']] });
});
test('give up asks first', () => {
  assert.deepEqual(giveUpPrompt(), { title: 'Give up?', line: "The race ends here, and you'll see your results.", confirm: 'Give up' });
});

test('Give up shows only mid-race, never while walking through a door', () => {
  assert.equal(giveUpShown(run({ startedAt: null }), false), false); // not started
  assert.equal(giveUpShown(run(), false), true);
  assert.equal(giveUpShown(run(), true), false); // between articles
  assert.equal(giveUpShown(run({ finished: 5000 }), false), false); // over (or waiting for routes)
  assert.equal(giveUpShown(null, false), false);
});

test('bonusText', () => {
  assert.equal(bonusText(0), '');
  assert.equal(bonusText(undefined), '');
  assert.equal(bonusText(1), ' · 1 bonus');
  assert.equal(bonusText(3), ' · 3 bonus');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, levelFor, dailyEntry, todaysRace, loadDaily } from '../src/daily.js';

test('dayKey uses the local date', () => {
  assert.equal(dayKey(new Date(2026, 11, 9, 23, 30)), '2026-12-09');
  assert.equal(dayKey(new Date(2027, 0, 3, 0, 5)), '2027-01-03');
});

test('levelFor follows the week', () => {
  // 2026-12-07 is a Monday
  const lv = [7, 8, 9, 10, 11, 12, 13].map((d) => levelFor(new Date(2026, 11, d)));
  assert.deepEqual(lv, ['easy', 'easy', 'medium', 'medium', 'hard', 'hard', 'extreme']);
});

test('todaysRace round-trips through dailyEntry', () => {
  const race = { start: 'Café', goal: 'Dog', trips: 2, routes: 40, level: 'medium', route: ['Café', 'Milk', 'Dog'] };
  const file = { days: { '2026-12-09': dailyEntry(race) } };
  assert.deepEqual(todaysRace(file, new Date(2026, 11, 9, 8)), { ...race, day: 'Wednesday' });
  assert.ok(!JSON.stringify(file).includes('Milk')); // scrambled
});

test('todaysRace: no entry, no file → null', () => {
  assert.equal(todaysRace({ days: {} }, new Date(2026, 11, 9)), null);
  assert.equal(todaysRace(null, new Date(2026, 11, 9)), null);
});

test('todaysRace: damaged w → empty route', () => {
  const file = { days: { '2026-12-09': { start: 'A', goal: 'B', trips: 2, routes: 3, level: 'medium', w: '%%%' } } };
  assert.deepEqual(todaysRace(file, new Date(2026, 11, 9)).route, []);
});

test('loadDaily: ok, 404, throw, too slow', async () => {
  const file = { days: {} };
  assert.deepEqual(await loadDaily(async () => ({ ok: true, json: async () => file })), file);
  assert.equal(await loadDaily(async () => ({ ok: false })), null);
  assert.equal(await loadDaily(async () => { throw new Error('x'); }), null);
  assert.equal(await loadDaily(() => new Promise(() => {}), 10), null);
});

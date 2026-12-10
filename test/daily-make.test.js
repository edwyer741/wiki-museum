import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillDays, pickDaily } from '../tools/daily/make.js';

const fake = (level, used) => {
  const n = used.size;
  return { start: `S${n}`, goal: `G${n}`, trips: 2, routes: 5, level, w: '' };
};

test('fillDays: empty file → a year from today', () => {
  const f = fillDays(null, new Date(2026, 11, 7), fake);
  const keys = Object.keys(f.days);
  assert.equal(keys.length, 365);
  assert.equal(keys[0], '2026-12-07');
  assert.equal(keys.at(-1), '2027-12-06');
  assert.equal(f.days['2026-12-13'].level, 'extreme');
});

test('fillDays: keeps future days, drops past ones', () => {
  const old = { start: 'Keep', goal: 'Me', trips: 3, routes: 9, level: 'medium', w: 'x' };
  const f = fillDays({ days: { '2026-12-01': fake('easy', new Set()), '2026-12-09': old } }, new Date(2026, 11, 7), fake);
  assert.equal(f.days['2026-12-01'], undefined);
  assert.deepEqual(f.days['2026-12-09'], old);
});

test('fillDays: used titles include kept days and grow', () => {
  const seen = [];
  const f = fillDays(
    { days: { '2026-12-08': { start: 'Keep', goal: 'Me', trips: 2, routes: 5, level: 'easy', w: '' } } },
    new Date(2026, 11, 7),
    (level, used) => { seen.push(new Set(used)); return fake(level, used); },
    3,
  );
  assert.ok(seen[0].has('Keep') && seen[0].has('Me'));
  assert.ok(seen[1].has('S2')); // the first pick counted
  assert.equal(Object.keys(f.days).length, 3);
});

test('pickDaily skips used titles and wrong levels', () => {
  const graph = { vital: [0, 1, 2], titles: ['A', 'B', 'C'] };
  const rate = (g, s, t) => ({ connected: true, trips: 2, routes: 50, route: [s, t] });
  const e = pickDaily(graph, 'easy', new Set(['A']), { rate });
  assert.ok(e.start !== 'A' && e.goal !== 'A');
  assert.equal(e.level, 'easy');
  assert.throws(() => pickDaily(graph, 'extreme', new Set(), { rate, budgetMs: 50 }), /No extreme pair found/);
});

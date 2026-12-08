import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratePair, makeTestGraph } from '../tools/race-server/search.js';

const g = makeTestGraph([['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D'], ['D', 'E'], ['X', 'A']]);
const id = (t) => g.idOf(t);
const pick = ({ connected, trips, routes, capped }) => (connected ? { connected, trips, routes, ...(capped ? { capped } : {}) } : { connected });

test('length and routes', () => assert.deepEqual(pick(ratePair(g, id('A'), id('E'))), { connected: true, trips: 3, routes: 2 }));
test('direct link', () => assert.deepEqual(pick(ratePair(g, id('A'), id('B'))), { connected: true, trips: 1, routes: 1 }));
test('longer chain through the start', () => assert.deepEqual(pick(ratePair(g, id('X'), id('E'))), { connected: true, trips: 4, routes: 2 }));
test('route is a real path', () => {
  const r = ratePair(g, id('A'), id('E')).route.map((i) => g.titles[i]);
  assert.equal(r.length, 4);
  assert.equal(r[0], 'A');
  assert.equal(r.at(-1), 'E');
  for (let i = 0; i + 1 < r.length; i++) assert.ok(g.hasEdge(r[i], r[i + 1]), `${r[i]} -> ${r[i + 1]}`);
});
test('one-way links', () => assert.deepEqual(pick(ratePair(g, id('E'), id('A'))), { connected: false }));
test('same article', () => assert.deepEqual(pick(ratePair(g, id('A'), id('A'))), { connected: false }));
test('repeat calls give the same answer', () => {
  ratePair(g, id('X'), id('E'));
  assert.deepEqual(pick(ratePair(g, id('A'), id('E'))), { connected: true, trips: 3, routes: 2 });
});
test('route counts are capped at 10,000', () => {
  const edges = [];
  for (let i = 0; i < 200; i++) {
    edges.push(['S', `a${i}`]);
    for (let j = 0; j < 200; j++) if (i === 0) edges.push([`b${j}`, 'E']);
    for (let j = 0; j < 200; j++) edges.push([`a${i}`, `b${j}`]);
  }
  const w = makeTestGraph(edges);
  assert.deepEqual(pick(ratePair(w, w.idOf('S'), w.idOf('E'))), { connected: true, trips: 3, routes: 10000, capped: true });
});

test('several shortest routes', () => {
  const r = ratePair(g, id('A'), id('E'), { examples: 3 });
  const routes = r.examples.map((p) => p.map((i) => g.titles[i]).join('>'));
  assert.deepEqual(routes.sort(), ['A>B>D>E', 'A>C>D>E']);
  assert.deepEqual(r.examples[0], r.route);
});
test('one route unless more are asked for', () => {
  assert.equal(ratePair(g, id('A'), id('E')).examples.length, 1);
});

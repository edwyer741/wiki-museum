import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanDump } from '../tools/linkmap/scan.js';
import { packGraph } from '../tools/linkmap/pack.js';
import { loadGraph, outLinks, inLinks } from '../tools/linkmap/graph.js';

test('pack and load the mini dump', async () => {
  const stage = await mkdtemp(join(tmpdir(), 'stage-'));
  const map = await mkdtemp(join(tmpdir(), 'map-'));
  await scanDump(createReadStream('test/fixtures/mini-dump.xml'), stage, { workers: 2 });
  const r = await packGraph(stage, map, { dumpDate: 'Thu, 03 Dec 2026 20:21:07 GMT' });
  assert.deepEqual(r, { articles: 3, links: 2 });
  const g = await loadGraph(map);
  assert.equal(g.n, 3);
  assert.equal(g.idOf('teas'), g.idOf('Tea'));
  assert.equal(g.idOf('tea'), g.idOf('Tea'));
  assert.equal(g.idOf('China'), -1);
  assert.equal(g.idOf(''), -1);
  assert.deepEqual([...outLinks(g, g.idOf('Tea'))], [g.idOf('Green tea')]);
  assert.deepEqual([...inLinks(g, g.idOf('Tea'))], [g.idOf('Green tea')]);
  assert.equal(g.titles[g.idOf('Green tea')], 'Green tea');
  assert.equal(g.info.dumpDate, 'Thu, 03 Dec 2026 20:21:07 GMT');
  assert.equal(g.vital.length, 0);
});

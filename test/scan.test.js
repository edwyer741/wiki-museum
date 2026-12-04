import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanDump } from '../tools/linkmap/scan.js';

test('scanDump splits pages, redirects and links', async () => {
  const out = await mkdtemp(join(tmpdir(), 'scan-'));
  const r = await scanDump(createReadStream('test/fixtures/mini-dump.xml'), out, { workers: 2 });
  assert.deepEqual(r, { pages: 3, redirects: 1 });
  assert.deepEqual((await readFile(join(out, 'titles.tsv'), 'utf8')).trim().split('\n').sort(), ['Empty', 'Green tea', 'Tea']);
  assert.equal((await readFile(join(out, 'redirects.tsv'), 'utf8')).trim(), 'Teas\tTea');
  const files = (await readdir(out)).filter((f) => f.startsWith('links-'));
  const links = (await Promise.all(files.map((f) => readFile(join(out, f), 'utf8')))).join('').trim().split('\n').sort();
  assert.deepEqual(links, ['Green tea\tTea', 'Tea\tGreen tea']);
});

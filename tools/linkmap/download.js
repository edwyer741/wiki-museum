// Downloads the Wikipedia dump (about 27 GB). If it stops partway, running
// it again carries on from where it stopped.
//   npm run linkmap:download
import { createWriteStream } from 'node:fs';
import { mkdir, stat, writeFile, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DUMP_URL, DUMP_FILE, APP_ID } from './paths.js';

await mkdir(dirname(DUMP_FILE), { recursive: true });
const head = await fetch(DUMP_URL, { method: 'HEAD', headers: { 'User-Agent': APP_ID } });
const total = Number(head.headers.get('content-length'));
const modified = head.headers.get('last-modified');

// A partial file from an older dump can't be continued: start over.
const stampFile = `${DUMP_FILE}.date`;
const oldStamp = await readFile(stampFile, 'utf8').catch(() => null);
let have = await stat(DUMP_FILE).then((s) => s.size).catch(() => 0);
if (oldStamp !== modified) have = 0;
await writeFile(stampFile, modified);

if (have === total) {
  console.log('Dump already downloaded.');
} else {
  console.log(`Downloading ${(total / 1e9).toFixed(1)} GB (dump from ${modified})${have ? `, continuing at ${(have / 1e9).toFixed(1)} GB` : ''}…`);
  const res = await fetch(DUMP_URL, { headers: { 'User-Agent': APP_ID, ...(have ? { Range: `bytes=${have}-` } : {}) } });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  let done = have;
  let lastPct = -1;
  const body = Readable.fromWeb(res.body);
  body.on('data', (chunk) => {
    done += chunk.length;
    const pct = Math.floor((done / total) * 100);
    if (pct !== lastPct) {
      lastPct = pct;
      console.log(`${pct}% (${(done / 1e9).toFixed(1)} GB)`);
    }
  });
  await pipeline(body, createWriteStream(DUMP_FILE, { flags: have ? 'a' : 'w' }));
  console.log('Download finished.');
}

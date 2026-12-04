// Stage 2: turns stage 1's text files into the finished link map:
//   titles.txt          every article, sorted; its line number is its ID
//   out-offsets.u32     where each article's outgoing links start…
//   out-targets.u32     …in this list of article IDs
//   in-offsets.u32      the same for incoming links
//   in-targets.u32
//   redirects.tsv       "redirect<TAB>article ID", chains already followed
//   info.json           dump date and counts
import { createReadStream, createWriteStream, openSync, writeSync, closeSync, readSync, fstatSync } from 'node:fs';
import { readdir, writeFile, mkdir, unlink } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { join } from 'node:path';
import { writeU32 } from './u32file.js';

async function* lines(file) {
  const rl = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) if (line) yield line;
}

export async function packGraph(stageDir, outDir, { dumpDate = null, log = () => {} } = {}) {
  await mkdir(outDir, { recursive: true });

  // Titles, sorted, numbered.
  const titles = [];
  for await (const t of lines(join(stageDir, 'titles.tsv'))) titles.push(t);
  titles.sort();
  const ids = new Map();
  let n = 0;
  for (const t of titles) if (!ids.has(t)) ids.set(t, n), (titles[n++] = t);
  titles.length = n;
  log(`${n} articles`);

  // Redirects, with chains followed (up to 5 steps); loops and dead ends dropped.
  const redirectTo = new Map();
  for await (const line of lines(join(stageDir, 'redirects.tsv'))) {
    const tab = line.indexOf('\t');
    redirectTo.set(line.slice(0, tab), line.slice(tab + 1));
  }
  const redirectId = new Map();
  for (const [from, to] of redirectTo) {
    if (ids.has(from)) continue; // a real article wins
    let t = to;
    for (let step = 0; step < 5 && !ids.has(t) && redirectTo.has(t); step++) t = redirectTo.get(t);
    const id = ids.get(t);
    if (id !== undefined) redirectId.set(from, id);
  }
  redirectTo.clear();
  log(`${redirectId.size} redirects`);
  const resolve = (t) => ids.get(t) ?? redirectId.get(t);

  // Pass 1: resolve every link and write it to a temporary edge file, counting.
  const outDeg = new Uint32Array(n + 1);
  const inDeg = new Uint32Array(n + 1);
  const edgeFile = join(outDir, 'edges.tmp');
  const fd = openSync(edgeFile, 'w');
  const buf = new Uint32Array(1 << 20);
  let used = 0;
  let edges = 0;
  const flush = () => {
    writeSync(fd, new Uint8Array(buf.buffer, 0, used * 4));
    used = 0;
  };
  const files = (await readdir(stageDir)).filter((f) => /^links-\d+\.tsv$/.test(f)).sort();
  for (const f of files) {
    for await (const line of lines(join(stageDir, f))) {
      const parts = line.split('\t');
      const src = ids.get(parts[0]);
      if (src === undefined) continue;
      const seen = new Set();
      for (let i = 1; i < parts.length; i++) {
        const dst = resolve(parts[i]);
        if (dst === undefined || dst === src || seen.has(dst)) continue;
        seen.add(dst);
        if (used + 2 > buf.length) flush();
        buf[used++] = src;
        buf[used++] = dst;
        outDeg[src]++;
        inDeg[dst]++;
        edges++;
      }
    }
    log(`read ${f}: ${edges} links so far`);
  }
  flush();
  closeSync(fd);

  // Offsets from the counts.
  const outOffsets = new Uint32Array(n + 1);
  const inOffsets = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) {
    outOffsets[i + 1] = outOffsets[i] + outDeg[i];
    inOffsets[i + 1] = inOffsets[i] + inDeg[i];
  }

  // Pass 2: place every edge.
  const outTargets = new Uint32Array(edges);
  const inTargets = new Uint32Array(edges);
  const outFill = outOffsets.slice(0, n);
  const inFill = inOffsets.slice(0, n);
  const rfd = openSync(edgeFile, 'r');
  const size = fstatSync(rfd).size;
  const bytes = new Uint8Array(buf.buffer);
  for (let pos = 0; pos < size; ) {
    const got = readSync(rfd, bytes, 0, Math.min(bytes.length, size - pos), pos);
    pos += got;
    for (let i = 0; i < got / 4; i += 2) {
      const src = buf[i];
      const dst = buf[i + 1];
      outTargets[outFill[src]++] = dst;
      inTargets[inFill[dst]++] = src;
    }
  }
  closeSync(rfd);
  await unlink(edgeFile);

  writeU32(join(outDir, 'out-offsets.u32'), outOffsets);
  writeU32(join(outDir, 'out-targets.u32'), outTargets);
  writeU32(join(outDir, 'in-offsets.u32'), inOffsets);
  writeU32(join(outDir, 'in-targets.u32'), inTargets);

  const tw = createWriteStream(join(outDir, 'titles.txt'));
  for (const t of titles) if (!tw.write(`${t}\n`)) await once(tw, 'drain');
  tw.end();
  await once(tw, 'finish');
  const rw = createWriteStream(join(outDir, 'redirects.tsv'));
  for (const [from, id] of redirectId) if (!rw.write(`${from}\t${id}\n`)) await once(rw, 'drain');
  rw.end();
  await once(rw, 'finish');

  await writeFile(join(outDir, 'info.json'), JSON.stringify({
    dumpDate, articles: n, links: edges, redirects: redirectId.size, builtAt: new Date().toISOString(),
  }, null, 2));
  return { articles: n, links: edges };
}

// Loads the finished link map into memory for fast searching.
//   graph.titles[id]        an article's title
//   graph.idOf('octopi')    an article's ID (follows redirects), or -1
//   outLinks(graph, id)     IDs this article links to
//   inLinks(graph, id)      IDs of articles linking to it
//   graph.vital             IDs of Wikipedia's Vital articles (random picks)
import { createReadStream, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { readU32 } from './u32file.js';
import { normalizeTitle } from './wikitext.js';

// Binary search in a sorted title list (same order as Array.prototype.sort).
export function findTitle(titles, t) {
  let lo = 0;
  let hi = titles.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const m = titles[mid];
    if (m === t) return mid;
    if (m < t) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function makeIdOf(titles, redirects) {
  return (text) => {
    const t = normalizeTitle(String(text ?? ''));
    if (!t) return -1;
    const id = findTitle(titles, t);
    if (id !== -1) return id;
    return redirects.get(t) ?? -1;
  };
}

export const outLinks = (g, id) => g.outTargets.subarray(g.outOffsets[id], g.outOffsets[id + 1]);
export const inLinks = (g, id) => g.inTargets.subarray(g.inOffsets[id], g.inOffsets[id + 1]);

export async function loadGraph(dir) {
  const titles = (await readFile(join(dir, 'titles.txt'), 'utf8')).split('\n');
  if (titles.at(-1) === '') titles.pop();
  const redirects = new Map();
  const rl = createInterface({ input: createReadStream(join(dir, 'redirects.tsv'), 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    const tab = line.indexOf('\t');
    if (tab > 0) redirects.set(line.slice(0, tab), Number(line.slice(tab + 1)));
  }
  const vitalFile = join(dir, 'vital.u32');
  return {
    n: titles.length,
    titles,
    redirects,
    outOffsets: readU32(join(dir, 'out-offsets.u32')),
    outTargets: readU32(join(dir, 'out-targets.u32')),
    inOffsets: readU32(join(dir, 'in-offsets.u32')),
    inTargets: readU32(join(dir, 'in-targets.u32')),
    vital: existsSync(vitalFile) ? readU32(vitalFile) : new Uint32Array(0),
    info: JSON.parse(await readFile(join(dir, 'info.json'), 'utf8')),
    idOf: makeIdOf(titles, redirects),
  };
}

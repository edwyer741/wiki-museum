// Stage 1: reads the dump's XML as it streams in, and writes:
//   titles.tsv     every main article (not redirects), one per line
//   redirects.tsv  "from<TAB>to" for every redirect page
//   links-<k>.tsv  each article's door links (written by helper threads)
import { Worker } from 'node:worker_threads';
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { normalizeTitle } from './wikitext.js';
import { SEVEN_ZIP } from './paths.js';

const BATCH = 500;

const XML_ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const decodeXml = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return XML_ENTITIES[e];
});

// Streams the uncompressed XML out of the .bz2 dump with 7-Zip.
export function openDump(file, { allowTruncated = false } = {}) {
  const child = spawn(SEVEN_ZIP, ['e', '-so', '-mmt=on', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.on('data', (d) => (errors += d));
  // If 7-Zip fails, the build must stop, not carry on with half a dump.
  child.on('close', (code) => {
    if (code !== 0 && !allowTruncated) {
      child.stdout.destroy(new Error(`7-Zip failed (exit code ${code}): ${errors.trim()}`));
    }
  });
  return child.stdout;
}

function readPage(xml) {
  const ns = /<ns>(\d+)<\/ns>/.exec(xml)?.[1];
  if (ns !== '0') return null;
  const title = decodeXml(/<title>([^<]*)<\/title>/.exec(xml)?.[1] ?? '');
  const redirect = /<redirect title="([^"]*)"/.exec(xml)?.[1];
  if (redirect !== undefined) return { title, redirect: decodeXml(redirect) };
  const text = /<text[^>]*?(?:\/>|>([\s\S]*?)<\/text>)/.exec(xml)?.[1] ?? '';
  return { title, text }; // still XML-escaped: the helper threads decode it
}

export async function scanDump(xmlStream, outDir, { workers = 12, onProgress } = {}) {
  await mkdir(outDir, { recursive: true });
  const titles = createWriteStream(join(outDir, 'titles.tsv'));
  const redirects = createWriteStream(join(outDir, 'redirects.tsv'));
  const pool = Array.from({ length: workers }, (_, k) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { workerData: { file: join(outDir, `links-${k}.tsv`) } });
    w.pending = 0;
    return w;
  });
  let failed = null;
  let next = 0;
  let pending = 0;
  const maxPending = workers * 4;
  for (const w of pool) {
    w.on('error', (err) => { failed = err; xmlStream.destroy(err); });
    w.on('message', (m) => {
      if (m !== 'done') return;
      pending--;
      if (pending < maxPending && xmlStream.isPaused()) xmlStream.resume();
    });
  }

  let pages = 0;
  let redirectCount = 0;
  let batch = [];
  const send = () => {
    if (!batch.length) return;
    pool[next++ % workers].postMessage(batch);
    pending++;
    batch = [];
    if (pending >= maxPending) xmlStream.pause();
  };
  const write = (stream, line) => {
    if (!stream.write(line) && !stream.waiting) {
      stream.waiting = true;
      xmlStream.pause();
      stream.once('drain', () => {
        stream.waiting = false;
        xmlStream.resume();
      });
    }
  };

  let buf = '';
  xmlStream.setEncoding('utf8');
  xmlStream.on('data', (chunk) => {
    buf += chunk;
    let start = buf.indexOf('<page>');
    while (start !== -1) {
      const end = buf.indexOf('</page>', start);
      if (end === -1) break;
      const page = readPage(buf.slice(start, end));
      if (page?.redirect !== undefined) {
        const to = normalizeTitle(page.redirect);
        if (to) { write(redirects, `${page.title}\t${to}\n`); redirectCount++; }
      } else if (page) {
        write(titles, `${page.title}\n`);
        pages++;
        batch.push({ title: page.title, text: page.text });
        if (batch.length >= BATCH) send();
        if (onProgress && pages % 100000 === 0) onProgress(pages);
      }
      buf = buf.slice(end + 7);
      start = buf.indexOf('<page>');
    }
    if (start === -1 && buf.length > 7) buf = buf.slice(-7); // keep a possible partial "<page>"
  });
  await new Promise((resolve, reject) => {
    xmlStream.on('end', resolve);
    xmlStream.on('error', reject);
    xmlStream.on('close', () => (xmlStream.readableEnded ? resolve() : reject(failed ?? new Error('The dump stream closed early'))));
  });
  if (failed) throw failed;
  send();

  // Wait for every batch, then close the helpers' files.
  while (pending > 0) await new Promise((r) => setTimeout(r, 50));
  await Promise.all(pool.map(async (w) => {
    w.postMessage('end');
    await new Promise((r) => w.on('message', (m) => m === 'ended' && r()));
    await w.terminate();
  }));
  titles.end();
  redirects.end();
  await Promise.all([once(titles, 'finish'), once(redirects, 'finish')]);
  return { pages, redirects: redirectCount };
}

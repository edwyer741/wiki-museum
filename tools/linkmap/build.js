// Builds the link map from the downloaded dump, start to finish:
//   1. scan:     stream the dump, pull out each article's door links
//   2. pack:     turn those into the compact map files
//   3. vital:    fetch the Vital articles list (for random picks)
//   4. validate: compare the map with the museum's real doors
// A finished stage is skipped next time. "--force" redoes everything;
// "--force-links" redoes from stage 1 but keeps the download.
//   npm run linkmap:build
import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { availableParallelism } from 'node:os';
import { DUMP_FILE, STAGE_DIR, MAP_DIR } from './paths.js';
import { openDump, scanDump } from './scan.js';
import { packGraph } from './pack.js';
import { loadGraph } from './graph.js';
import { fetchVital } from './vital.js';

const force = process.argv.includes('--force') || process.argv.includes('--force-links');
const log = (msg) => console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);
const started = Date.now();

if (!existsSync(DUMP_FILE)) {
  console.log('No dump yet. Run "npm run linkmap:download" first.');
  process.exit(1);
}
if (force) {
  await rm(STAGE_DIR, { recursive: true, force: true });
  await rm(MAP_DIR, { recursive: true, force: true });
}

const scanDone = join(STAGE_DIR, 'done.json');
if (!existsSync(scanDone)) {
  log('Stage 1: reading the dump (the longest part, about an hour or two)…');
  await rm(STAGE_DIR, { recursive: true, force: true });
  const workers = Math.max(2, availableParallelism() - 3);
  const r = await scanDump(openDump(DUMP_FILE), STAGE_DIR, { workers, onProgress: (n) => log(`  ${n.toLocaleString()} articles`) });
  if (r.pages < 1000000) throw new Error(`Only ${r.pages} articles found: the dump looks incomplete.`);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(scanDone, JSON.stringify(r));
  log(`Stage 1 done: ${r.pages.toLocaleString()} articles, ${r.redirects.toLocaleString()} redirects`);
}

if (!existsSync(join(MAP_DIR, 'info.json'))) {
  log('Stage 2: packing the map…');
  const dumpDate = await readFile(`${DUMP_FILE}.date`, 'utf8').catch(() => null);
  const r = await packGraph(STAGE_DIR, MAP_DIR, { dumpDate, log: (m) => log(`  ${m}`) });
  log(`Stage 2 done: ${r.articles.toLocaleString()} articles, ${r.links.toLocaleString()} links`);
}

let graph = await loadGraph(MAP_DIR);
if (!existsSync(join(MAP_DIR, 'vital.u32'))) {
  log('Stage 3: fetching the Vital articles list…');
  await fetchVital(graph, { outDir: MAP_DIR, log: (m) => log(`  ${m}`) });
  graph = await loadGraph(MAP_DIR);
}

const validatePath = new URL('./validate.js', import.meta.url);
if (existsSync(validatePath)) {
  log('Stage 4: checking the map against the museum…');
  const { validate, printReport } = await import(validatePath);
  printReport(await validate(graph, { log: (m) => log(`  ${m}`) }));
}
log(`All done in ${Math.round((Date.now() - started) / 60000)} min.`);

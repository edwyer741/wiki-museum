// Measures thousands of random Vital → Vital pairs, to set the difficulty
// cut-offs (tools/race-server/difficulty.json) from real data.
//   npm run linkmap:calibrate           (20,000 pairs)
//   npm run linkmap:calibrate -- 5000   (fewer, faster)
import { MAP_DIR } from './paths.js';
import { loadGraph } from './graph.js';
import { ratePair } from '../race-server/search.js';
import { classify, LEVELS } from '../race-server/difficulty.js';

const count = Number(process.argv[2]) || 20000;
const graph = await loadGraph(MAP_DIR);
const vital = graph.vital;
console.log(`Measuring ${count.toLocaleString()} random pairs of ${vital.length.toLocaleString()} Vital articles…`);

const BUCKETS = [[1, 1], [2, 5], [6, 20], [21, 100], [101, 1000], [1001, 9999], [10000, Infinity]];
const bucketName = ([a, b]) => (b === Infinity ? '10,000+' : a === b ? `${a}` : `${a}–${b}`);
const byTrips = new Map();
const levels = Object.fromEntries(LEVELS.map((l) => [l, 0]));
let unconnected = 0;
const started = Date.now();
const samples = [];
for (let i = 0; i < count; i++) {
  const s = vital[Math.floor(Math.random() * vital.length)];
  const g = vital[Math.floor(Math.random() * vital.length)];
  if (s === g) { i--; continue; }
  const r = ratePair(graph, s, g);
  if (!r.connected) { unconnected++; continue; }
  samples.push([r.trips, r.routes]);
  const row = byTrips.get(r.trips) ?? new Array(BUCKETS.length).fill(0);
  row[BUCKETS.findIndex(([a, b]) => r.routes >= a && r.routes <= b)]++;
  byTrips.set(r.trips, row);
  levels[classify(r.trips, r.routes)]++;
}
const ms = Date.now() - started;
const n = samples.length;
const pct = (x) => `${((x / n) * 100).toFixed(1)}%`.padStart(6);

console.log(`\nDone in ${(ms / 1000).toFixed(1)} s (${(ms / count).toFixed(1)} ms per pair). Not connected: ${unconnected}.`);
console.log('\nShare of pairs by trips (rows) and number of shortest routes (columns):');
console.log(`trips  ${BUCKETS.map((b) => bucketName(b).padStart(8)).join('')}   total`);
for (const t of [...byTrips.keys()].sort((a, b) => a - b)) {
  const row = byTrips.get(t);
  console.log(`${String(t).padStart(5)}  ${row.map((c) => pct(c).padStart(8)).join('')}  ${pct(row.reduce((a, b) => a + b, 0))}`);
}
console.log('\nWith the current difficulty.json:');
for (const l of LEVELS) console.log(`  ${l.padEnd(8)} ${pct(levels[l])}`);

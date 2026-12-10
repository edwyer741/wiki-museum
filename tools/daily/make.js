// Picks the daily races: one pair per day, from today through a year ahead,
// saved in public/daily.json (which goes online with the game).
//   npm run daily
// Days already in the file are never changed, so a pushed day stays the same
// for everyone; running it again only adds days at the end (and drops days
// before today). No article is used twice in the file. Run it again before
// the last date it prints (about once a year), then push.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { pickRandom } from '../race-server/random.js';
import { ratePair } from '../race-server/search.js';
import { dayKey, levelFor, dailyEntry } from '../../src/daily.js';

export const DAILY_FILE = 'public/daily.json';

// The file with every day from `today` through `days` days on: kept days as
// they were, missing ones from pick(level, used). `used`: every title in the file.
export function fillDays(file, today, pick, days = 365) {
  const first = dayKey(today);
  const kept = Object.entries(file?.days ?? {}).filter(([key]) => key >= first);
  const old = Object.fromEntries(kept);
  const used = new Set(kept.flatMap(([, e]) => [e.start, e.goal]));
  const out = {};
  for (let i = 0; i < days; i++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const key = dayKey(date);
    if (old[key]) {
      out[key] = old[key];
      continue;
    }
    const entry = pick(levelFor(date), used);
    used.add(entry.start);
    used.add(entry.goal);
    out[key] = entry;
  }
  return { days: out };
}

// One pair of exactly `level`, neither article already used.
export function pickDaily(graph, level, used, { rate = ratePair, budgetMs = 20000 } = {}) {
  const deadline = Date.now() + budgetMs;
  do {
    const left = Math.max(1, Math.min(2000, deadline - Date.now()));
    const r = pickRandom(graph, { level }, rate, left);
    if (!r.connected || !r.exact) continue;
    const start = graph.titles[r.startId];
    const goal = graph.titles[r.goalId];
    if (used.has(start) || used.has(goal)) continue;
    return dailyEntry({ start, goal, trips: r.trips, routes: r.routes, level: r.level, route: r.route.map((id) => graph.titles[id]) });
  } while (Date.now() < deadline);
  throw new Error(`No ${level} pair found`);
}

// Run from the command line: load the real map and fill the file.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { loadGraph } = await import('../linkmap/graph.js');
  const { MAP_DIR } = await import('../linkmap/paths.js');
  console.log('Loading link map…');
  const graph = await loadGraph(MAP_DIR).catch((err) => {
    console.error(`Couldn't load the link map from ${MAP_DIR}.\nBuild it first: npm run linkmap:build\n(${err.message})`);
    process.exit(1);
  });
  const before = await readFile(DAILY_FILE, 'utf8').then(JSON.parse).catch(() => null);
  const today = new Date();
  let added = 0;
  const file = fillDays(before, today, (level, used) => {
    added++;
    if (added % 50 === 0) console.log(`  ${added} days picked…`);
    return pickDaily(graph, level, used);
  });
  await writeFile(DAILY_FILE, `${JSON.stringify(file, null, 2)}\n`);
  const last = Object.keys(file.days).at(-1);
  console.log(`${added} days added.`);
  console.log(`Pairs run to ${last}. Run npm run daily again before then, and push.`);
}

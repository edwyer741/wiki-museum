// Checks the link map against the museum's real doors. For a sample of Vital
// articles it fetches the live article, runs the game's own src/wiki.js on
// it, and compares that door list with the map's links.
//   mapInGame: share of the map's links that really are doors
//   gameInMap: share of the doors that the map knows about
// Both should be at least 0.95.
import { DOMParser, parseHTML } from 'linkedom';
import { outLinks } from './graph.js';
import { APP_ID } from './paths.js';

// src/wiki.js expects a browser; give it the few pieces it uses.
globalThis.DOMParser ??= DOMParser;
globalThis.Node ??= parseHTML('<p></p>').window.Node ?? { TEXT_NODE: 3, ELEMENT_NODE: 1 };
const { parseArticle } = await import('../../src/wiki.js');

const API = 'https://en.wikipedia.org/w/api.php';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchDoors(title) {
  const params = new URLSearchParams({
    action: 'parse', page: title, prop: 'text', format: 'json', formatversion: '2',
    redirects: '1', disableeditsection: '1', disabletoc: '1',
  });
  let data;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': APP_ID, 'Api-User-Agent': APP_ID } });
    if (res.ok) {
      data = await res.json();
      break;
    }
    // Asked to slow down: wait, then try again (a few times at most).
    if (attempt === 3) throw new Error(`Wikipedia returned ${res.status}`);
    await wait(30000 * (attempt + 1));
  }
  if (data.error) throw new Error(data.error.info);
  const article = parseArticle(data.parse.title, data.parse.text);
  return article.sections.flatMap((s) => s.blocks.flatMap((b) => b.links ?? []));
}

// The same "random" sample every run, so changes can be compared.
function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// titles: check exactly these articles instead of the Vital sample.
export async function validate(graph, { sample = 200, seed = 7, titles = null, log = () => {} } = {}) {
  const rand = seeded(seed);
  const pool = [...graph.vital];
  const picks = [];
  while (picks.length < Math.min(sample, pool.length)) {
    picks.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  if (titles) picks.splice(0, picks.length, ...titles.map((t) => graph.idOf(t)).filter((id) => id !== -1));
  const results = [];
  for (const [k, id] of picks.entries()) {
    const title = graph.titles[id];
    try {
      const doors = await fetchDoors(title);
      const game = new Set();
      const unknown = [];
      for (const d of doors) {
        const did = graph.idOf(d);
        if (did === -1) unknown.push(d);
        else if (did !== id) game.add(did);
      }
      const map = new Set(outLinks(graph, id));
      const onlyMap = [...map].filter((x) => !game.has(x)).map((x) => graph.titles[x]);
      const onlyGame = [...game].filter((x) => !map.has(x)).map((x) => graph.titles[x]).concat(unknown);
      const both = map.size - onlyMap.length;
      results.push({
        title,
        mapInGame: map.size ? both / map.size : 1,
        gameInMap: game.size + unknown.length ? both / (game.size + unknown.length) : 1,
        onlyMap, onlyGame,
      });
    } catch (err) {
      log(`skipped ${title}: ${err.message}`);
    }
    if ((k + 1) % 25 === 0) log(`${k + 1}/${picks.length} articles checked`);
    await wait(1500); // be gentle: one article every 1.5 s
  }
  const avg = (key) => results.reduce((s, r) => s + r[key], 0) / (results.length || 1);
  const worst = [...results].sort((a, b) => (a.mapInGame + a.gameInMap) - (b.mapInGame + b.gameInMap)).slice(0, 10);
  return { checked: results.length, mapInGame: avg('mapInGame'), gameInMap: avg('gameInMap'), worst, results };
}

export function printReport(r) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  console.log(`\nChecked ${r.checked} articles against the museum's doors:`);
  console.log(`  map links that are real doors: ${pct(r.mapInGame)}`);
  console.log(`  doors the map knows about:     ${pct(r.gameInMap)}`);
  console.log(r.mapInGame >= 0.95 && r.gameInMap >= 0.95 ? '  Good: the map matches the museum.' : '  Below 95%: the map needs better rules.');
  for (const w of r.worst.slice(0, 5)) {
    console.log(`\n  ${w.title}: ${pct(w.mapInGame)} / ${pct(w.gameInMap)}`);
    console.log(`    only in map:  ${w.onlyMap.slice(0, 12).join(' | ')}`);
    console.log(`    only in game: ${w.onlyGame.slice(0, 12).join(' | ')}`);
  }
}

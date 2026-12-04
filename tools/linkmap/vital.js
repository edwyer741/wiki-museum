// Fetches Wikipedia's Level 4 Vital articles (about 10,000 important topics).
// Random race picks come from this list, so they're articles people know.
import { join } from 'node:path';
import { writeU32 } from './u32file.js';
import { APP_ID } from './paths.js';

const API = 'https://en.wikipedia.org/w/api.php';
const SKIP = /alerts|draft|removed|candidates|archive/i; // talk-ish pages, not lists

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  const res = await fetch(url, { headers: { 'User-Agent': APP_ID, 'Api-User-Agent': APP_ID } });
  if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`);
  return res.json();
}

// Follows the API's "continue" until every result is in.
async function* pagesOf(params) {
  let cont = {};
  do {
    const data = await api({ ...params, ...cont });
    yield data;
    cont = data.continue ?? null;
  } while (cont);
}

export async function fetchVital(graph, { outDir, log = () => {} } = {}) {
  const lists = [];
  for await (const data of pagesOf({ action: 'query', list: 'allpages', apnamespace: '4', apprefix: 'Vital articles/Level 4/', apfilterredir: 'nonredirects', aplimit: 'max' })) {
    for (const p of data.query.allpages) if (!SKIP.test(p.title)) lists.push(p.title);
  }
  log(`${lists.length} Vital article list pages`);
  const ids = new Set();
  const missing = [];
  for (const list of lists) {
    for await (const data of pagesOf({ action: 'query', prop: 'links', titles: list, plnamespace: '0', pllimit: 'max' })) {
      for (const page of data.query.pages) {
        for (const { title } of page.links ?? []) {
          const id = graph.idOf(title);
          if (id === -1) missing.push(title);
          else ids.add(id);
        }
      }
    }
  }
  const arr = Uint32Array.from([...ids].sort((a, b) => a - b));
  if (outDir) writeU32(join(outDir, 'vital.u32'), arr);
  log(`${arr.length} Vital articles found, ${missing.length} not in the map`);
  return { ids: arr, missing };
}

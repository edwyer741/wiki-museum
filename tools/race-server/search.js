// Finds the shortest path between two articles in the link map, and counts
// how many different shortest routes there are.
//
// It searches from both ends at once: forward from the start along links,
// and backward from the goal along "what links here", always growing the
// smaller side. Where the two searches touch, every shortest route crosses
// exactly one link from the forward side to the backward side, so the
// number of routes is the sum, over those links, of
//   (routes from the start to the link's tail) × (routes from its head to the goal).
import { outLinks, inLinks, makeIdOf } from '../linkmap/graph.js';

export const ROUTE_CAP = 10000;
const BIG = 1e15; // counts stop growing here (no overflow)

// Search state lives on the graph and is reused between calls. A "stamp"
// says which search a value belongs to, so nothing has to be cleared.
function stateOf(g) {
  if (!g.searchState) {
    g.searchState = {
      gen: 0,
      fStamp: new Uint32Array(g.n), fDepth: new Uint16Array(g.n), fCount: new Float64Array(g.n),
      bStamp: new Uint32Array(g.n), bDepth: new Uint16Array(g.n), bCount: new Float64Array(g.n),
    };
  }
  return g.searchState;
}

// `examples`: how many different shortest routes to rebuild (each crosses a
// different link where the two searches meet).
export function ratePair(g, startId, goalId, { examples = 1 } = {}) {
  if (startId < 0 || goalId < 0 || startId === goalId) return { connected: false };
  const st = stateOf(g);
  const gen = ++st.gen;
  const { fStamp, fDepth, fCount, bStamp, bDepth, bCount } = st;
  fStamp[startId] = gen; fDepth[startId] = 0; fCount[startId] = 1;
  bStamp[goalId] = gen; bDepth[goalId] = 0; bCount[goalId] = 1;
  let front = [startId];
  let back = [goalId];

  while (front.length && back.length) {
    const forward = front.length <= back.length;
    let best = Infinity;
    let routes = 0;
    let meets = [];
    const next = [];
    if (forward) {
      for (const u of front) {
        for (const v of outLinks(g, u)) {
          if (bStamp[v] === gen) {
            const len = fDepth[u] + 1 + bDepth[v];
            if (len < best) { best = len; routes = 0; meets = []; }
            if (len === best) {
              routes = Math.min(BIG, routes + fCount[u] * bCount[v]);
              if (meets.length < examples) meets.push([u, v]);
            }
          }
          if (best !== Infinity) continue; // found: finish this layer, grow no more
          if (fStamp[v] !== gen) {
            fStamp[v] = gen; fDepth[v] = fDepth[u] + 1; fCount[v] = fCount[u];
            next.push(v);
          } else if (fDepth[v] === fDepth[u] + 1) {
            fCount[v] = Math.min(BIG, fCount[v] + fCount[u]);
          }
        }
      }
    } else {
      for (const v of back) {
        for (const u of inLinks(g, v)) {
          if (fStamp[u] === gen) {
            const len = fDepth[u] + 1 + bDepth[v];
            if (len < best) { best = len; routes = 0; meets = []; }
            if (len === best) {
              routes = Math.min(BIG, routes + fCount[u] * bCount[v]);
              if (meets.length < examples) meets.push([u, v]);
            }
          }
          if (best !== Infinity) continue;
          if (bStamp[u] !== gen) {
            bStamp[u] = gen; bDepth[u] = bDepth[v] + 1; bCount[u] = bCount[v];
            next.push(u);
          } else if (bDepth[u] === bDepth[v] + 1) {
            bCount[u] = Math.min(BIG, bCount[u] + bCount[v]);
          }
        }
      }
    }
    if (best !== Infinity) {
      const paths = meets.map(([u, v]) => rebuild(g, st, gen, u, v));
      const capped = routes > ROUTE_CAP;
      return {
        connected: true,
        trips: best,
        routes: capped ? ROUTE_CAP : routes,
        capped,
        route: paths[0],
        examples: paths,
      };
    }
    if (forward) front = next;
    else back = next;
  }
  return { connected: false };
}

// One shortest route: walk back from u to the start, and on from v to the goal.
function rebuild(g, st, gen, u, v) {
  const { fStamp, fDepth, bStamp, bDepth } = st;
  const head = [u];
  for (let cur = u; fDepth[cur] > 0; ) {
    for (const p of inLinks(g, cur)) {
      if (fStamp[p] === gen && fDepth[p] === fDepth[cur] - 1) { cur = p; break; }
    }
    head.push(cur);
  }
  const tail = [v];
  for (let cur = v; bDepth[cur] > 0; ) {
    for (const q of outLinks(g, cur)) {
      if (bStamp[q] === gen && bDepth[q] === bDepth[cur] - 1) { cur = q; break; }
    }
    tail.push(cur);
  }
  return [...head.reverse(), ...tail];
}

// A small graph from [from, to] title pairs, shaped like a loaded link map.
export function makeTestGraph(edges, { vital } = {}) {
  const titles = [...new Set(edges.flat())].sort();
  const index = new Map(titles.map((t, i) => [t, i]));
  const n = titles.length;
  const pairs = [...new Set(edges.map(([a, b]) => `${index.get(a)},${index.get(b)}`))].map((s) => s.split(',').map(Number));
  const csr = (key, other) => {
    const offsets = new Uint32Array(n + 1);
    for (const p of pairs) offsets[p[key] + 1]++;
    for (let i = 0; i < n; i++) offsets[i + 1] += offsets[i];
    const fill = offsets.slice(0, n);
    const targets = new Uint32Array(pairs.length);
    for (const p of pairs) targets[fill[p[key]]++] = p[other];
    return [offsets, targets];
  };
  const [outOffsets, outTargets] = csr(0, 1);
  const [inOffsets, inTargets] = csr(1, 0);
  const redirects = new Map();
  const g = {
    n, titles, redirects, outOffsets, outTargets, inOffsets, inTargets,
    vital: Uint32Array.from(vital ? vital.map((t) => index.get(t)) : titles.map((_, i) => i)),
    info: { dumpDate: 'Thu, 03 Dec 2026 20:21:07 GMT', articles: n, links: pairs.length },
    idOf: makeIdOf(titles, redirects),
    hasEdge: (a, b) => pairs.some(([x, y]) => x === index.get(a) && y === index.get(b)),
  };
  return g;
}

// Random race picks. The random side comes from Wikipedia's Vital articles,
// so it's something people have heard of. Keeps trying random candidates
// until one matches the asked-for difficulty; if time runs out, returns the
// closest one it found (marked exact: false).
import { ratePair } from './search.js';
import { classify, levelDistance } from './difficulty.js';

export function pickRandom(graph, { level, startId = -1, goalId = -1 }, rate = ratePair, budgetMs = 2000) {
  const vital = graph.vital;
  if (!vital.length) return { connected: false };
  const any = () => vital[Math.floor(Math.random() * vital.length)];
  const deadline = Date.now() + budgetMs;
  let best = null;
  let bestScore = Infinity;
  for (let tries = 0; tries < 100000 && (tries === 0 || Date.now() < deadline); tries++) {
    const s = startId >= 0 ? startId : any();
    const g = goalId >= 0 ? goalId : any();
    if (s === g) continue;
    const r = rate(graph, s, g);
    if (!r.connected) continue;
    const got = classify(r.trips, r.routes);
    const result = { ...r, startId: s, goalId: g, level: got };
    if (!level || got === level) return { ...result, exact: true };
    // Closest: nearest level first, then the fewest/most routes toward it.
    const score = levelDistance(got, level) * 1e6 + Math.abs(Math.log(r.routes + 1) - (level === 'extreme' ? 0 : 10));
    if (score < bestScore) { best = result; bestScore = score; }
  }
  return best ? { ...best, exact: false } : { connected: false };
}

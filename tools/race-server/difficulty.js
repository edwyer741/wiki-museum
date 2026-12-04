// How hard a race is, from the shortest path's length (trips) and how many
// different shortest routes there are. The cut-offs live in difficulty.json,
// set from measuring thousands of random pairs (npm run linkmap:calibrate).
import { readFileSync } from 'node:fs';

export const LEVELS = ['easy', 'medium', 'hard', 'extreme'];

export const DEFAULT_RULES = JSON.parse(readFileSync(new URL('./difficulty.json', import.meta.url), 'utf8'));

// The first rule the pair meets wins: at most `maxTrips` trips and at least
// `minRoutes` routes. Anything else is Extreme, and so is a single route
// (only one way through: a needle in a haystack), however short.
export function classify(trips, routes, rules = DEFAULT_RULES) {
  if (routes <= 1) return 'extreme';
  for (const r of rules.levels) {
    if (trips <= r.maxTrips && routes >= r.minRoutes) return r.level;
  }
  return 'extreme';
}

export const levelDistance = (a, b) => Math.abs(LEVELS.indexOf(a) - LEVELS.indexOf(b));

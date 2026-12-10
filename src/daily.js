// The daily race: one pair a day, the same for everyone, harder as the week
// goes on (like the NYT crossword). The pairs are picked ahead of time on the
// host's PC (npm run daily, tools/daily/make.js) and saved in public/daily.json,
// which goes online with the game. "Today" is the player's own date.
import { hideRoute, showRoute } from './race.js';

// By getDay(): Sunday first.
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_LEVELS = ['extreme', 'easy', 'easy', 'medium', 'medium', 'hard', 'hard'];

const pad = (n) => String(n).padStart(2, '0');

// 'YYYY-MM-DD' for the local date (not UTC: late evening is still today).
export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function levelFor(date) {
  return DAY_LEVELS[date.getDay()];
}

// A race as stored in the file: the route scrambled like the race link's w=.
export function dailyEntry(race) {
  const { start, goal, trips, routes, level } = race;
  return { start, goal, trips, routes, level, w: hideRoute(race.route ?? []) };
}

// Today's pair as an ordinary race (plus the weekday's name), or null.
export function todaysRace(file, date) {
  const e = file?.days?.[dayKey(date)];
  if (!e?.start || !e?.goal) return null;
  const route = e.w ? showRoute(e.w) : '';
  return {
    start: e.start,
    goal: e.goal,
    trips: e.trips ?? null,
    routes: e.routes ?? null,
    level: e.level ?? null,
    route: route ? route.split('|') : [],
    day: DAY_NAMES[date.getDay()],
  };
}

// Fetches daily.json; null if it's missing, broken or slow.
export async function loadDaily(fetchFn, wait = 3000) {
  const ask = async () => {
    const res = await fetchFn('./daily.json', { cache: 'no-store' });
    return res.ok ? res.json() : null;
  };
  const late = new Promise((resolve) => setTimeout(() => resolve(null), wait));
  return Promise.race([ask().catch(() => null), late]);
}

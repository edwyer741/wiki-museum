// The race: start and goal, timer, trips, and saving your place so a page
// refresh carries on where you were. Plain logic only, no 3D: main.js shows
// it on screen. Nothing here touches how museums are built.

// Where friends open race links.
export const ONLINE_URL = 'https://edwyer741.github.io/wiki-museum/';

const SAVE_KEY = 'wikiMuseum.save';
export const LEVELS = ['easy', 'medium', 'hard', 'extreme'];

// --- Race links ---------------------------------------------------------------
// ?start=Camera&goal=Nikon&trips=2&routes=14&level=easy&w=Q2FtZXJhfE5pa29u
// The shortest route is scrambled (w), so nobody reads the answer in the
// address bar by accident. Older links carry it readable (route=Camera|Nikon).

// Titles joined with "|" (Wikipedia titles never contain it), as UTF-8, in
// URL-safe base64.
export function hideRoute(route) {
  const bytes = new TextEncoder().encode(route.join('|'));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function showRoute(text) {
  try {
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return ''; // damaged: no route
  }
}

export function readRaceLink(params) {
  const start = params.get('start');
  const goal = params.get('goal');
  if (!start || !goal) return null;
  const num = (k) => (params.has(k) && Number.isFinite(Number(params.get(k))) ? Number(params.get(k)) : null);
  const level = params.get('level');
  const route = params.has('w') ? showRoute(params.get('w')) : params.get('route');
  return {
    start,
    goal,
    trips: num('trips'),
    routes: num('routes'),
    level: LEVELS.includes(level) ? level : null,
    route: route ? route.split('|').map((t) => t.trim()).filter(Boolean) : [],
  };
}

// Wikipedia titles never contain "|", so route parts are joined with it
// (URL encoding takes care of "&", "?" and the rest).
export function makeRaceLink(race, base = ONLINE_URL) {
  const params = new URLSearchParams({ start: race.start, goal: race.goal });
  if (race.trips != null) params.set('trips', race.trips);
  if (race.routes != null) params.set('routes', race.routes);
  if (race.level) params.set('level', race.level);
  if (race.route?.length) params.set('w', hideRoute(race.route));
  return `${base}?${params}`;
}

// --- A run: one player's attempt at a race ------------------------------------

// goalNow: the goal's title on Wikipedia today, if it was renamed after the
// link map was built (looked up when the race starts).
export function newRun(race) {
  return { race, startedAt: null, trips: [], finished: null, goalNow: null };
}

// The clock starts the first time you step into the start museum.
export function beginTimer(run, now) {
  if (run.startedAt == null) run.startedAt = now;
}

// Every door is a trip, back door included (portals aren't: same article).
export function recordTrip(run, title, back) {
  run.trips.push({ title, back: Boolean(back) });
}

// Giving up ends the race where you stand. The shortest routes from there are
// filled in later, if the race server answers (main.js).
export function giveUp(run, at, now) {
  run.finished ??= now;
  run.gaveUp = { at, routes: null, trips: null };
}

export function elapsed(run, now) {
  if (run.startedAt == null) return 0;
  return (run.finished ?? now) - run.startedAt;
}

// `loadedTitle` is the article's real title (after redirects), as is the goal.
export function isGoal(run, loadedTitle) {
  return loadedTitle === run.race.goal || (run.goalNow != null && loadedTitle === run.goalNow);
}

export function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// --- Surviving a refresh ------------------------------------------------------
// Saved in the tab's sessionStorage: gone when the tab closes.

export function saveState(storage, state) {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // storage full or blocked: carrying on without saving is fine
  }
}

export function loadState(storage) {
  try {
    const raw = storage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearState(storage) {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // nothing to clear
  }
}

// True if a player standing at (x, z) wouldn't overlap any wall. Same maths
// as PlayerControls.resolveCollisions (walls are line segments).
export function spotIsClear(colliders, x, z, radius = 0.35) {
  for (const s of colliders) {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len2 = dx * dx + dz * dz;
    let t = len2 ? ((x - s.ax) * dx + (z - s.az) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const dist = Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t));
    if (dist < radius + (s.r ?? 0)) return false;
  }
  return true;
}

// Distance from point (px, pz) to the segment a–b.
function pointToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// True if you could walk in a straight line from (ax, az) to (bx, bz)
// without going through a wall or pillar.
export function lineIsClear(colliders, ax, az, bx, bz) {
  const cross = (ox, oz, px, pz, qx, qz) => (px - ox) * (qz - oz) - (pz - oz) * (qx - ox);
  for (const s of colliders) {
    const d1 = cross(ax, az, bx, bz, s.ax, s.az);
    const d2 = cross(ax, az, bx, bz, s.bx, s.bz);
    const d3 = cross(s.ax, s.az, s.bx, s.bz, ax, az);
    const d4 = cross(s.ax, s.az, s.bx, s.bz, bx, bz);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return false;
    const r = s.r ?? 0;
    if (r > 0 && Math.min(
      pointToSegment(s.ax, s.az, ax, az, bx, bz), pointToSegment(s.bx, s.bz, ax, az, bx, bz),
    ) < r) return false;
  }
  return true;
}

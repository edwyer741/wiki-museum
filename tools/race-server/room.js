// In-memory state for one race night. Pure logic: no network, no clock of its own
// (callers pass `now` in milliseconds).
import { randomBytes } from 'node:crypto';

// Rooms kept per route, and their total length; past either, the rest are
// only counted. The length cap keeps one player's long titles from making
// every snapshot huge.
const MAX_ROUTE = 300;
const MAX_ROUTE_CHARS = 3000;

export function createRoom({ maxPlayers = 8, countdownMs = 3000, leftAfterMs = 60000 } = {}) {
  const players = new Map(); // token -> player, in join order
  const removed = new Set(); // tokens of players the host removed
  const listeners = [];
  const removeListeners = [];
  let version = 0;
  let nextId = 1;
  let hostToken = null;
  let race = null;
  let startsAt = null;

  const room = { invite: null };

  function changed() {
    version++;
    for (const fn of listeners) fn();
  }

  function resetProgress(p, inRace) {
    p.inRace = inRace;
    p.status = inRace ? 'racing' : 'waiting';
    p.article = null;
    p.trips = 0;
    p.time = null;
    p.bonus = 0;
    p.route = []; // every room entered while racing, in order
    p.routeMore = 0;
    p.routeChars = 0;
  }

  function add(name, now, host) {
    const token = randomBytes(16).toString('hex');
    const p = { id: nextId++, name, host, lastSeen: now };
    resetProgress(p, false);
    players.set(token, p);
    if (host) hostToken = token;
    return { token, id: p.id };
  }

  // Looks the token up and marks the player as seen. Returns the player or an error.
  function lookup(token, now) {
    if (removed.has(token)) return { error: 'removed' };
    const p = players.get(token);
    if (!p) return { error: 'unknown' };
    if (now > p.lastSeen) p.lastSeen = now;
    return { p };
  }

  const racing = (p) => p.inRace && p.status === 'racing';
  const isLeft = (p, now) => racing(p) && now - p.lastSeen > leftAfterMs;
  let leftIds = new Set(); // ids shown as 'left' at the last tick

  room.join = (name, now) => {
    // The host's seat is reserved, so guests fill at most maxPlayers - 1.
    let guests = 0;
    for (const q of players.values()) if (!q.host) guests++;
    if (guests >= maxPlayers - 1) return { error: 'full' };
    const r = add(name, now, false);
    changed();
    return r;
  };

  room.hostJoin = (name, now) => {
    if (hostToken) {
      const p = players.get(hostToken);
      p.lastSeen = now;
      if (p.name !== name) {
        p.name = name;
        changed();
      }
      return { token: hostToken, id: p.id };
    }
    const r = add(name, now, true);
    changed();
    return r;
  };

  room.remove = (id) => {
    for (const [token, p] of players) {
      if (p.id !== id) continue;
      if (p.host) return false;
      players.delete(token);
      removed.add(token);
      for (const fn of removeListeners) fn(token);
      changed();
      return true;
    }
    return false;
  };

  room.publish = (r) => {
    race = r; // progress and startsAt stay until start()
    changed();
  };

  room.start = (now) => {
    if (!race) return { error: 'no race' };
    startsAt = now + countdownMs;
    for (const p of players.values()) {
      resetProgress(p, true);
      p.lastSeen = Math.max(p.lastSeen, now);
    }
    changed();
    return { startsAt };
  };

  room.enter = (token, title, trips, now) => {
    const { p, error } = lookup(token, now);
    if (error) return { error };
    if (p.status !== 'finished' && p.status !== 'gave up') {
      p.article = title;
      p.trips = trips;
      // A retried message repeats the last title; it is added once.
      if (racing(p) && title !== p.route[p.route.length - 1]) {
        const fits = p.routeMore === 0 && p.route.length < MAX_ROUTE
          && p.routeChars + title.length <= MAX_ROUTE_CHARS;
        if (fits) { p.route.push(title); p.routeChars += title.length; } else p.routeMore++;
      }
      changed();
    }
    return {};
  };

  room.finish = (token, trips, now) => {
    const { p, error } = lookup(token, now);
    if (error) return { error };
    if (racing(p) && startsAt !== null && now >= startsAt) {
      p.status = 'finished';
      p.trips = trips;
      p.time = now - startsAt;
      changed();
    }
    return {};
  };

  // Bonus goals only count once the player is done, and only ever go up.
  room.bonus = (token, count, now) => {
    const { p, error } = lookup(token, now);
    if (error) return { error };
    if (p.inRace && (p.status === 'finished' || p.status === 'gave up') && count > p.bonus) {
      p.bonus = count;
      changed();
    }
    return {};
  };

  room.giveUp = (token, at, trips, now) => {
    const { p, error } = lookup(token, now);
    if (error) return { error };
    if (racing(p)) {
      p.status = 'gave up';
      p.trips = trips;
      p.article = at;
      p.time = Math.max(0, now - startsAt);
      changed();
    }
    return {};
  };

  room.leave = (token) => {
    const { p, error } = lookup(token, 0);
    if (error) return { error };
    players.delete(token);
    if (p.host) hostToken = null;
    changed();
    return {};
  };

  room.seen = (token, now) => {
    const { p, error } = lookup(token, now);
    if (error) return { error };
    return {};
  };

  // fn(token) runs when the host removes a player (for the routes layer only; never in a snapshot).
  room.onRemove = (fn) => { removeListeners.push(fn); };

  room.onChange = (fn) => {
    listeners.push(fn);
  };

  // Announces a change when the set of 'left' players differs from the last tick's set.
  room.tick = (now) => {
    const ids = new Set();
    for (const p of players.values()) if (isLeft(p, now)) ids.add(p.id);
    const same = ids.size === leftIds.size && [...ids].every((id) => leftIds.has(id));
    leftIds = ids;
    if (!same) changed();
  };

  // A route is shown only once its player is done: mid-race it would point at the goal.
  const done = (p) => p.status === 'finished' || p.status === 'gave up';

  room.snapshot = (now) => ({
    version,
    serverNow: now,
    race,
    startsAt,
    players: [...players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      host: p.host,
      inRace: p.inRace,
      status: isLeft(p, now) ? 'left' : p.status,
      article: p.article,
      trips: p.trips,
      time: p.time,
      bonus: p.bonus,
      route: done(p) ? [...p.route] : null,
      routeMore: done(p) ? p.routeMore : 0,
    })),
  });

  Object.defineProperty(room, 'version', { get: () => version, enumerable: true });
  return room;
}

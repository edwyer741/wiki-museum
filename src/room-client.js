// The browser's side of a race night: finds the room, joins it, keeps one
// long-poll "wait" request open, sends messages in order, and estimates the
// server's clock. Relative URLs, so it works on both doors.
import { hideRoute, readRaceLink } from './race.js';

export const ROOM_SIZE = 8;
const ROOM_KEY = 'wm-room';
const NAME_KEY = 'wm-room-name';
const JOIN_ERRORS = { 409: 'full', 429: 'busy', 400: 'bad name' };

async function readJson(res) {
  try { return await res.json(); } catch { return undefined; }
}

export async function findRoom(fetchFn, wait = 3000) {
  let timer;
  try {
    const ask = (async () => {
      const res = await fetchFn('./room/info', { cache: 'no-store' });
      if (res.status !== 200) return null;
      const body = await readJson(res);
      if (!body || body.room !== true) return null;
      return { room: true, host: body.host === true, invite: typeof body.invite === 'string' ? body.invite : null };
    })();
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), wait); });
    return await Promise.race([ask, timeout]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function roomRace(race) {
  return {
    start: race.start,
    goal: race.goal,
    trips: race.trips,
    routes: race.routes,
    level: race.level ?? null,
    w: race.w ?? hideRoute(race.route ?? []),
  };
}

export function raceFromRoom(r) {
  const params = new URLSearchParams();
  params.set('start', r.start);
  params.set('goal', r.goal);
  for (const k of ['trips', 'routes', 'level', 'w']) if (r[k] !== null && r[k] !== undefined) params.set(k, String(r[k]));
  return readRaceLink(params);
}

export function serverOffset(samples) {
  return samples.length ? Math.max(...samples) : 0;
}

export function createRoomClient({
  fetch, storage, host = false, now = Date.now,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), retryMs = 2000, lostAfter = 3,
  reportRetryMs = 1000, reportTries = 5, minGapMs = 400, postTimeoutMs = 10000,
}) {
  let identity = null; // the host's lives here only
  let samples = [];
  let running = false;
  let stopped = false;
  let snapshotFn = () => {};
  let statusFn = () => {};
  let queue = Promise.resolve();

  const readStored = () => {
    try {
      const v = JSON.parse(storage.getItem(ROOM_KEY));
      return v && typeof v.token === 'string' ? { token: v.token, id: v.id } : null;
    } catch { return null; }
  };
  const me = () => identity ?? (host ? null : readStored());

  async function post(type, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), postTimeoutMs);
    try {
      const res = await fetch(`./room/${type}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
        signal: controller.signal,
      });
      const json = await readJson(res);
      return { status: res.status, body: json === undefined ? null : json };
    } catch { return { status: 0, body: null }; } finally { clearTimeout(timer); }
  }

  function enqueue(run) {
    const result = queue.then(run);
    queue = result.then(() => {}, () => {});
    return result;
  }

  async function loop() {
    let since = 0;
    let failures = 0;
    let lost = false;
    while (!stopped) {
      let res;
      let body;
      const token = me()?.token;
      const startedAt = now();
      try {
        res = await fetch(`./room/wait?since=${since}&token=${encodeURIComponent(token)}`, { cache: 'no-store' });
        body = await readJson(res);
      } catch { res = null; }
      if (stopped) break;
      if (!res || body === undefined || res.status >= 500) {
        failures += 1;
        if (failures >= lostAfter && !lost) { lost = true; statusFn('lost'); }
        await sleep(retryMs);
        continue;
      }
      failures = 0;
      if (lost) { lost = false; statusFn('ok'); }
      if (res.status === 403) {
        if (me()?.token !== token) continue; // an old identity's wait; carry on with the current one
        const why = body && body.error === 'removed' ? 'removed' : 'unknown';
        if (why === 'unknown') { identity = null; try { storage.removeItem(ROOM_KEY); } catch { /* ignore */ } }
        statusFn(why);
        break;
      }
      if (res.status === 429 || res.status === 400) { await sleep(retryMs); continue; }
      if (res.status === 200 && body) {
        samples.push(body.serverNow - now());
        if (samples.length > 10) samples = samples.slice(-10);
        if (body.nothing) continue;
        // Not news: another tab on the same token took over the wait. Pause, or
        // two tabs would answer each other's waits as fast as the line allows.
        if (!(body.version > since)) { await sleep(retryMs); continue; }
        since = body.version;
        snapshotFn(body);
        // Space the waits: the server allows only a few per second per token.
        const gap = minGapMs - (now() - startedAt);
        if (gap > 0) await sleep(gap);
        continue;
      }
      await sleep(retryMs); // any other answer: never spin
    }
    running = false;
  }

  function start() {
    stopped = false;
    if (running) return;
    running = true;
    loop();
  }

  return {
    savedName() {
      try { return storage.getItem(NAME_KEY) || ''; } catch { return ''; }
    },
    me,
    async join(name) {
      let res;
      let body;
      try {
        res = await fetch(host ? './room/host-join' : './room/join', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
        });
        body = await readJson(res);
      } catch { return { error: 'lost' }; }
      if (JOIN_ERRORS[res.status]) return { error: JOIN_ERRORS[res.status] };
      if (res.status !== 200 || !body || typeof body.token !== 'string') return { error: 'lost' };
      identity = { token: body.token, id: body.id };
      try {
        storage.setItem(NAME_KEY, name);
        if (!host) storage.setItem(ROOM_KEY, JSON.stringify(identity));
      } catch { /* storage may be blocked; the night still works */ }
      start();
      return { ok: true };
    },
    connect() {
      if (host || !me()) return false;
      start();
      return true;
    },
    send(type, body) {
      return enqueue(() => post(type, body));
    },
    // Progress reports: carry the token, keep their order, and on 429, a network
    // failure/timeout (0) or a 5xx try again (holding the queue, so a later report
    // cannot overtake) up to reportTries. The server is idempotent for these.
    report(type, body) {
      return enqueue(async () => {
        const token = me()?.token;
        if (!token) return { status: 0, body: null };
        let result = { status: 0, body: null };
        for (let attempt = 1; attempt <= reportTries; attempt++) {
          result = await post(type, { ...body, token });
          if (result.status !== 429 && result.status !== 0 && result.status < 500) return result;
          if (attempt < reportTries) await sleep(reportRetryMs);
        }
        return result;
      });
    },
    offset: () => serverOffset(samples),
    onSnapshot(fn) { snapshotFn = fn; },
    onStatus(fn) { statusFn = fn; },
    stop() { stopped = true; },
  };
}

// The public door: the only part of the race server friends reach over the
// internet (through a tunnel to 127.0.0.1). It serves the built game's files
// from a fixed list and the guest room messages; nothing else. No link-map
// tools, no host actions, no path ever joined onto a folder.
//   GET  /room/info                      → { room: true }
//   POST /room/join|enter|finish|bonus|giveup|leave
//   GET  /room/wait?since=N&token=T      held until the room changes
import http from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { checkMessage, readJson } from './messages.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.woff2': 'font/woff2',
};
const SAFE = { 'X-Content-Type-Options': 'nosniff' };
const TOKEN = /^[0-9a-f]{32}$/;
const VERSION = /^\d{1,15}$/;

// URL path → { body, type }, for every regular file under distDir whose type is
// in the table. Symlinks and dot-files are skipped. Built and read into memory
// once, so every request shares one buffer (no disk reads, no per-request copies).
function listFiles(distDir) {
  const root = resolve(distDir);
  const files = new Map();
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const ext = extname(entry.name).toLowerCase();
      if (entry.isDirectory()) walk(join(dir, entry.name), `${prefix}${entry.name}/`);
      else if (entry.isFile() && Object.hasOwn(TYPES, ext))
        files.set(`${prefix}${entry.name}`, { body: readFileSync(join(dir, entry.name)), type: TYPES[ext] });
    }
  };
  walk(root, '/');
  return files;
}

function sendJson(res, status, body, extra = {}) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SAFE, ...extra };
  // An error may leave a body unread: don't keep the connection for more.
  if (status >= 400) headers.Connection = 'close';
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

const STATUS = { full: 409, unknown: 403, removed: 403 };
const reply = (r, ok) => (r.error ? { status: STATUS[r.error] ?? 400, body: { error: r.error } } : { status: 200, body: ok(r) });

// What guests may send: message type → (room, checked value, now) → { status, body }.
export const GUEST_ACTIONS = new Map([
  ['join', (room, v, t) => reply(room.join(v.name, t), (r) => ({ token: r.token, id: r.id }))],
  ['enter', (room, v, t) => reply(room.enter(v.token, v.title, v.trips, t), () => ({ ok: true }))],
  ['bonus', (room, v, t) => reply(room.bonus(v.token, v.count, t), () => ({ ok: true }))],
  ['finish', (room, v, t) => reply(room.finish(v.token, v.trips, t), () => ({ ok: true }))],
  ['giveup', (room, v, t) => reply(room.giveUp(v.token, v.at, v.trips, t), () => ({ ok: true }))],
  ['leave', (room, v) => reply(room.leave(v.token), () => ({ ok: true }))],
]);

// The room's routes with their limits, shared by both doors:
//   - per token at most `perSecond` messages a second and, counted apart, `waitsPerSecond` (3) waits a second (429);
//   - one held wait per token (a newer one answers the older with the snapshot);
//   - at most `joinsPerSecond` accepted joins a second in all, there being no token yet (429);
//   - at most `maxWaits` held waits in total (429);
//   - bodies through readJson (413/400).
// info() is the body of GET /room/info.
// handle(req, res, path, query) returns false when the path is not a room route.
// close() answers every held wait; call it before closing the server.
export function createRoomRoutes(room, {
  holdMs = 25000, now = Date.now, actions = GUEST_ACTIONS, maxWaits = 40, perSecond = 5, waitsPerSecond = 3, joinsPerSecond = 2, info = () => ({ room: true }),
} = {}) {
  const held = new Map(); // token -> { res, timer }
  const counts = new Map(); // token -> times of the last `perSecond` accepted messages, oldest first

  const waitCounts = new Map(); // token -> times of the last `waitsPerSecond` accepted waits, oldest first

  // Sliding window: refused when `limit` entries were accepted in the last 1000 ms.
  function tooFast(map, limit, token, t) {
    const times = map.get(token) ?? [];
    if (times.length >= limit && t - times[0] < 1000) return true;
    times.push(t);
    if (times.length > limit) times.shift();
    map.set(token, times);
    return false;
  }
  const forget = (token) => { counts.delete(token); waitCounts.delete(token); };
  // A removed player's token is never counted again: drop what it holds.
  room.onRemove?.(forget);

  // Joins have no token to count against: one window for everybody.
  const joinTimes = [];
  function joinsTooFast(t) {
    if (joinTimes.length >= joinsPerSecond && t - joinTimes[0] < 1000) return true;
    joinTimes.push(t);
    if (joinTimes.length > joinsPerSecond) joinTimes.shift();
    return false;
  }

  // Answers a held wait: the snapshot, or "nothing" when the hold ran out.
  function answer(token, nothing) {
    const w = held.get(token);
    if (!w) return;
    held.delete(token);
    clearTimeout(w.timer);
    const t = now();
    const seen = room.seen(token, t);
    if (seen.error) return sendJson(w.res, 403, { error: seen.error });
    sendJson(w.res, 200, nothing ? { version: room.version, serverNow: t, nothing: true } : room.snapshot(t));
  }

  room.onChange(() => { for (const token of [...held.keys()]) answer(token, false); });

  function wait(res, query) {
    const token = query.get('token') ?? '';
    const since = query.get('since') ?? '';
    if (!TOKEN.test(token)) return sendJson(res, 403, { error: 'unknown' });
    const t = now();
    const seen = room.seen(token, t);
    if (seen.error) return sendJson(res, 403, { error: seen.error });
    // Waits have their own window: two tabs on one token can't trade waits without pause.
    if (tooFast(waitCounts, waitsPerSecond, token, t)) return sendJson(res, 429, { error: 'too many messages' });
    if (!VERSION.test(since)) return sendJson(res, 400, { error: 'bad since' });
    if (room.version > Number(since)) return sendJson(res, 200, room.snapshot(t));
    answer(token, false); // a newer wait replaces the older one
    if (held.size >= maxWaits) return sendJson(res, 429, { error: 'too many waits' });
    const timer = setTimeout(() => answer(token, true), holdMs);
    timer.unref();
    const entry = { res, timer };
    held.set(token, entry);
    res.on('close', () => {
      if (held.get(token) !== entry) return;
      held.delete(token);
      clearTimeout(timer);
    });
  }

  async function message(req, res, type) {
    const body = await readJson(req);
    const check = checkMessage(type, body);
    if (!check.ok) return sendJson(res, 400, { error: check.error });
    const v = check.value;
    const t = now();
    if (v.token !== undefined) {
      const seen = room.seen(v.token, t);
      if (seen.error) return sendJson(res, 403, { error: seen.error });
      if (tooFast(counts, perSecond, v.token, t)) return sendJson(res, 429, { error: 'too many messages' });
    }
    if (type === 'join' && joinsTooFast(t)) return sendJson(res, 429, { error: 'too many joins' });
    const r = actions.get(type)(room, v, t);
    if (type === 'leave' && r.status === 200) forget(v.token);
    sendJson(res, r.status, r.body);
  }

  async function handle(req, res, path, query) {
    if (path === '/room/info' && req.method === 'GET') { sendJson(res, 200, info()); return true; }
    if (path === '/room/wait' && req.method === 'GET') { wait(res, query); return true; }
    if (path.startsWith('/room/') && req.method === 'POST' && actions.has(path.slice(6))) {
      try {
        await message(req, res, path.slice(6));
      } catch (err) {
        if (!res.headersSent) sendJson(res, err.status === 413 || err.status === 400 ? err.status : 500, { error: err.status ? err.message : 'server error' });
      }
      return true;
    }
    return false;
  }

  function close() {
    for (const token of [...held.keys()]) answer(token, true);
  }

  // Test hook: how many tokens each window holds.
  const windowSizes = () => ({ messages: counts.size, waits: waitCounts.size });

  return { handle, close, windowSizes };
}

export function createPublicServer(room, { distDir = 'dist', holdMs = 25000, now = Date.now, joinsPerSecond } = {}) {
  const files = listFiles(distDir);
  const routes = createRoomRoutes(room, { holdMs, now, ...(joinsPerSecond === undefined ? {} : { joinsPerSecond }) });

  const server = http.createServer(async (req, res) => {
    try {
      // The raw path, never decoded: it must match a listed key exactly.
      const url = req.url ?? '';
      const q = url.indexOf('?');
      const path = q === -1 ? url : url.slice(0, q);
      const query = new URLSearchParams(q === -1 ? '' : url.slice(q + 1));
      if (await routes.handle(req, res, path, query)) return;
      const key = path === '/' ? '/index.html' : path;
      const file = files.get(key);
      if (file === undefined) return sendJson(res, 404, { error: 'Not found' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET, HEAD' });
      const { body, type } = file;
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, ...SAFE });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      if (!res.headersSent) sendJson(res, 404, { error: 'Not found' });
      else res.destroy();
    }
  });
  // Slow or idle clients don't hold sockets for long.
  server.headersTimeout = 10000;
  server.requestTimeout = 10000;
  server.setTimeout(holdMs + 15000);
  server.maxConnections = 200;

  // Held waits keep their connections open: answer them first so close() finishes.
  const closeServer = server.close.bind(server);
  server.close = (cb) => {
    routes.close();
    const r = closeServer(cb);
    server.closeIdleConnections();
    return r;
  };
  return server;
}

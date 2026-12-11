// The race server: runs on the host's PC while you set up races.
//   npm run race      then open http://localhost:8787
// It loads the link map, answers the setup screen's questions, and serves
// the game itself from the same address.
//   /api/info                         map date and size
//   /api/lookup?title=octopi          → { title: "Octopus" }
//   /api/rate?start=…&goal=…          shortest path, routes, difficulty
//     [&examples=N]                   …and up to 3 different shortest routes
//   /api/random?level=…[&start=…|&goal=…]
// On a race night (with a room) the host's room routes too:
//   GET  /room/info                      → { room: true, host: true, invite }
//   GET  /room/wait?since=N&token=T      as on the public door
//   POST /room/host-join|publish|start|remove|enter|finish|bonus|giveup|leave
// Every request must carry Host localhost:<port> or 127.0.0.1:<port>, and
// must not come from another site (Sec-Fetch-Site: cross-site).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ratePair } from './search.js';
import { classify } from './difficulty.js';
import { pickRandom } from './random.js';
import { GUEST_ACTIONS, createRoomRoutes } from './public-door.js';

const PORT = Number(process.env.PORT) || 8787;
// Only this PC can reach the server (friends use the online game): no
// Windows Firewall prompt, nothing open on the network.
const HOST = '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

function describe(graph, r, startId, goalId, exact = true, examples = 0) {
  const base = { start: graph.titles[startId], goal: graph.titles[goalId], connected: r.connected };
  if (!r.connected) return { ...base, exact };
  return {
    ...base,
    trips: r.trips,
    routes: r.routes,
    capped: Boolean(r.capped),
    level: r.level ?? classify(r.trips, r.routes),
    route: r.route.map((id) => graph.titles[id]),
    ...(examples ? { examples: r.examples.map((p) => p.map((id) => graph.titles[id])) } : {}),
    exact,
  };
}

// The host's messages, on top of the guest ones (but not join: guests join
// through the public door). Same shape as GUEST_ACTIONS.
const ok = () => ({ status: 200, body: { ok: true } });
const PRIVATE_ACTIONS = new Map([
  ...[...GUEST_ACTIONS].filter(([type]) => type !== 'join'),
  ['host-join', (room, v, t) => ({ status: 200, body: room.hostJoin(v.name, t) })],
  ['publish', (room, v) => { room.publish(v.race); return ok(); }],
  ['start', (room, v, t) => {
    const r = room.start(t);
    return r.error ? { status: 400, body: { error: r.error } } : { status: 200, body: { startsAt: r.startsAt } };
  }],
  // Refused for the host's own seat and for ids not in the room.
  ['remove', (room, v) => (room.remove(v.id) ? ok() : { status: 400, body: { error: 'cannot remove' } })],
]);

// The private door: only this PC's own pages may use it.
//   - Host must be localhost:<port> or 127.0.0.1:<port> (stops DNS rebinding).
//   - Room messages must be JSON (other sites can't send that without a CORS
//     preflight, which is never answered) and any Origin must be this server's.
const sameHost = (value, port) => {
  const v = (value ?? '').toLowerCase();
  return v === `localhost:${port}` || v === `127.0.0.1:${port}`;
};
const isJson = (type) => (type ?? '').split(';')[0].trim().toLowerCase() === 'application/json';
const sameOrigin = (origin, port) => origin === undefined || origin === `http://localhost:${port}` || origin === `http://127.0.0.1:${port}`;

// With a room (a race night), the host's room routes are added under /room/.
// Without one (npm run race), /room/* is just a missing file, as before.
export function createServer(graph, { distDir = 'dist', room = null, holdMs = 25000, now = Date.now } = {}) {
  const root = resolve(distDir);
  const json = (res, status, body) => {
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    // An error may leave a body unread: don't keep the connection for more.
    if (status >= 400) headers.Connection = 'close';
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
  };
  const routes = room && createRoomRoutes(room, {
    holdMs, now, actions: PRIVATE_ACTIONS, info: () => ({ room: true, host: true, invite: room.invite }),
  });
  const find = (res, text) => {
    const id = graph.idOf(text);
    if (id === -1) json(res, 404, { error: `No article called "${text ?? ''}"` });
    return id;
  };

  const server = http.createServer(async (req, res) => {
    const port = server.address()?.port;
    if (!sameHost(req.headers.host, port)) return json(res, 403, { error: 'Forbidden' });
    // A page on another site (an <img> or fetch in the host's browser) must not make this PC work.
    if (req.headers['sec-fetch-site'] === 'cross-site') return json(res, 403, { error: 'Forbidden' });
    const url = new URL(req.url, 'http://localhost');
    const q = url.searchParams;
    try {
      if (routes && url.pathname.startsWith('/room/')) {
        if (req.method === 'POST' && (!isJson(req.headers['content-type']) || !sameOrigin(req.headers.origin, port)))
          return json(res, 403, { error: 'Forbidden' });
        if (await routes.handle(req, res, url.pathname, q)) return;
      }
      switch (url.pathname) {
        case '/api/info':
          return json(res, 200, { dumpDate: graph.info.dumpDate, articles: graph.n });
        case '/api/lookup': {
          const id = find(res, q.get('title'));
          if (id !== -1) json(res, 200, { title: graph.titles[id] });
          return;
        }
        case '/api/rate': {
          const s = find(res, q.get('start'));
          if (s === -1) return;
          const g = find(res, q.get('goal'));
          if (g === -1) return;
          // Up to 3 routes (the give-up screen shows them).
          const want = q.has('examples') ? Math.min(3, Math.max(1, Math.floor(Number(q.get('examples'))) || 1)) : 0;
          return json(res, 200, describe(graph, ratePair(graph, s, g, { examples: want || 1 }), s, g, true, want));
        }
        case '/api/random': {
          let startId = -1;
          let goalId = -1;
          if (q.get('start')) { startId = find(res, q.get('start')); if (startId === -1) return; }
          if (q.get('goal')) { goalId = find(res, q.get('goal')); if (goalId === -1) return; }
          const r = pickRandom(graph, { level: q.get('level'), startId, goalId });
          if (!r.connected) return json(res, 200, { connected: false, error: 'No connected article found' });
          return json(res, 200, describe(graph, r, r.startId, r.goalId, r.exact));
        }
      }
      // Anything else: a file of the built game.
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1);
      const file = normalize(join(root, rel));
      // Inside the game folder only (not a neighbour like "dist-x").
      if (file !== root && !file.startsWith(root + sep)) return json(res, 403, { error: 'Forbidden' });
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch (err) {
      if (err.code === 'ENOENT') return json(res, 404, { error: 'Not found' });
      console.error(err);
      json(res, 500, { error: err.message });
    }
  });
  if (!routes) return server;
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

export function startServer(graph, port = PORT, options = {}) {
  return createServer(graph, options).listen(port, HOST);
}

// Started from the command line: load the real map and listen.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { loadGraph } = await import('../linkmap/graph.js');
  const { MAP_DIR } = await import('../linkmap/paths.js');
  console.log('Loading link map…');
  const t = Date.now();
  const graph = await loadGraph(MAP_DIR).catch((err) => {
    console.error(`Couldn't load the link map from ${MAP_DIR}.\nBuild it first: npm run linkmap:build\n(${err.message})`);
    process.exit(1);
  });
  console.log(`Loaded ${graph.n.toLocaleString()} articles in ${Math.round((Date.now() - t) / 1000)} s.`);
  startServer(graph).once('listening', () => {
    console.log(`Race server ready: http://localhost:${PORT}`);
    console.log('Leave this window open while you set up races. Press Ctrl+C to stop.');
  });
}

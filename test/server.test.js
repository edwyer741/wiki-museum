import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { makeTestGraph } from '../tools/race-server/search.js';
import { createServer } from '../tools/race-server/server.js';
import { pickRandom } from '../tools/race-server/random.js';

const g = makeTestGraph([['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D'], ['D', 'E'], ['E', 'A'], ['X', 'A']], { vital: ['A', 'B', 'D', 'E'] });
let server;
let base;
before(async () => {
  server = createServer(g, { distDir: 'test/fixtures/site' });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());
const get = async (path) => {
  const res = await fetch(base + path);
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() };
};

test('info', async () => assert.deepEqual((await get('/api/info')).body, { dumpDate: 'Thu, 03 Dec 2026 20:21:07 GMT', articles: 6 }));
test('lookup finds articles', async () => assert.deepEqual(await get('/api/lookup?title=a'), { status: 200, body: { title: 'A' } }));
test('lookup misses', async () => {
  const r = await get('/api/lookup?title=Nope');
  assert.equal(r.status, 404);
  assert.equal(r.body.error, 'No article called "Nope"');
});
test('rate', async () => {
  const { body } = await get('/api/rate?start=A&goal=E');
  assert.deepEqual({ ...body, level: undefined }, { start: 'A', goal: 'E', connected: true, trips: 3, routes: 2, capped: false, level: undefined, route: body.route, exact: true });
  assert.equal(body.route.length, 4);
  assert.ok(['easy', 'medium', 'hard', 'extreme'].includes(body.level));
});
test('rate an unconnected pair', async () => {
  const { body } = await get('/api/rate?start=A&goal=X');
  assert.equal(body.connected, false);
});
test('random goal keeps the start', async () => {
  const { body } = await get('/api/random?level=easy&start=A');
  assert.equal(body.start, 'A');
  assert.ok(['B', 'D', 'E'].includes(body.goal));
  assert.equal(body.connected, true);
});
test('random start keeps the goal', async () => {
  const { body } = await get('/api/random?level=hard&goal=E');
  assert.equal(body.goal, 'E');
  assert.notEqual(body.start, 'E');
});
test('the game is served', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.body, /Wiki Museum test/);
});
test('pickRandom returns the closest match when none is exact', () => {
  const rate = () => ({ connected: true, trips: 2, routes: 50, route: [] });
  const r = pickRandom(g, { level: 'extreme', startId: g.idOf('A') }, rate, 20);
  assert.equal(r.exact, false);
  assert.equal(r.connected, true);
});

test('the race server only listens on this PC (no firewall prompt, not on the network)', async () => {
  const { startServer } = await import('../tools/race-server/server.js');
  const s = startServer(g, 0, { distDir: 'test/fixtures/site' });
  await new Promise((r) => s.once('listening', r));
  assert.equal(s.address().address, '127.0.0.1');
  s.close();
});

test('files outside the game folder are refused, even in a folder with a similar name', async () => {
  assert.equal((await get('/..%2Fsite-x%2Findex.html')).status, 403);
});

// Raw request: fetch won't let us set Host.
function rawGet(path, host) {
  return new Promise((resolve, reject) => {
    const port = server.address().port;
    const req = http.request({ host: '127.0.0.1', port, path, headers: { Host: host, Connection: 'close' } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

test('a rebinding Host is refused, on every path', async () => {
  for (const path of ['/api/info', '/api/lookup?title=a', '/', '/index.html']) {
    assert.equal(await rawGet(path, 'evil.com'), 403, path);
    assert.equal(await rawGet(path, `evil.com:${server.address().port}`), 403, path);
    assert.equal(await rawGet(path, `127.0.0.1:${server.address().port}`), 200, path);
  }
});

test('room routes are 404 without a room', async () => {
  const res = await fetch(`${base}/room/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 404);
  assert.equal((await get('/room/info')).status, 404);
});

test('rate with examples', async () => {
  const { body } = await get('/api/rate?start=A&goal=E&examples=3');
  assert.deepEqual(body.examples.map((p) => p.join('>')).sort(), ['A>B>D>E', 'A>C>D>E']);
  const capped = await get('/api/rate?start=A&goal=E&examples=50');
  assert.ok(capped.body.examples.length <= 3);
  assert.equal((await get('/api/rate?start=A&goal=E')).body.examples, undefined);
});

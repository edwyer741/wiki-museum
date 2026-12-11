import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createRoom } from '../tools/race-server/room.js';
import { createPublicServer } from '../tools/race-server/public-door.js';

let room;
let server;
let port;
before(async () => {
  room = createRoom();
  server = createPublicServer(room, { distDir: 'test/fixtures/site', holdMs: 200, joinsPerSecond: 1000 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => server.close());

// Raw request: the path goes out exactly as written (fetch would clean it).
function raw(method, path, body, at = port) {
  return new Promise((resolve, reject) => {
    const headers = { Connection: 'close' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const req = http.request({ host: '127.0.0.1', port: at, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const json = res.headers['content-type']?.includes('json');
        resolve({ status: res.statusCode, headers: res.headers, text, body: json ? JSON.parse(text) : text });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const post = (type, body) => raw('POST', `/room/${type}`, JSON.stringify(body));
const wait = (since, token) => raw('GET', `/room/wait?since=${since}&token=${token}`);

test('serves listed files', async () => {
  const r = await raw('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.text, /Wiki Museum test/);
  assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal((await raw('GET', '/index.html')).status, 200);
  assert.equal((await raw('GET', '/index.html?v=1')).status, 200);
  assert.equal((await raw('HEAD', '/')).status, 200);
  assert.equal((await raw('POST', '/index.html', '{}')).status, 405);
  assert.equal((await raw('GET', '/nope.html')).status, 404);
});
test('path tricks never reach a file outside the list', async () => {
  for (const p of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..\\secret.txt', '//secret.txt',
    '/C:/Windows/win.ini', '/index.html/../../secret.txt', '/%2e%2e%5csecret.txt',
    '/./index.html', '/%69ndex.html', '/INDEX.HTML', 'http://127.0.0.1/index.html', '*']) {
    const r = await raw('GET', p);
    assert.equal(r.status, 404, p);
    assert.doesNotMatch(r.text, /top secret/, p);
  }
});
test('no setup tools or host actions on the public door', async () => {
  for (const p of ['/api/info', '/api/random?level=easy', '/room/publish', '/room/start', '/room/remove', '/room/host-join'])
    assert.equal((await raw(p.startsWith('/api') ? 'GET' : 'POST', p, '{}')).status, 404, p);
});
test('room info', async () => {
  const r = await raw('GET', '/room/info');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { room: true });
});
test('join, enter, and a wait that answers on change', async () => {
  const j = await post('join', { name: 'Ann' });
  assert.equal(j.status, 200);
  assert.match(j.body.token, /^[0-9a-f]{32}$/);
  assert.equal(typeof j.body.id, 'number');
  const since = room.version;
  const held = wait(since, j.body.token);
  await new Promise((r) => setTimeout(r, 30));
  const e = await post('enter', { token: j.body.token, title: 'Octopus', trips: 1 });
  assert.equal(e.status, 200);
  assert.deepEqual(e.body, { ok: true });
  const w = await held;
  assert.equal(w.status, 200);
  assert.ok(w.body.version > since);
  assert.equal(w.body.players.find((p) => p.id === j.body.id).article, 'Octopus');
  assert.equal(JSON.stringify(w.body).includes(j.body.token), false);
});
test('a wait behind the times answers at once', async () => {
  const j = await post('join', { name: 'Cat' });
  const w = await wait(0, j.body.token);
  assert.equal(w.status, 200);
  assert.equal(w.body.version, room.version);
  assert.ok(Array.isArray(w.body.players));
});
test('wait answers "nothing" after the hold', async () => {
  const j = await post('join', { name: 'Bob' });
  const since = room.version;
  const t = Date.now();
  const w = await wait(since, j.body.token);
  assert.equal(w.status, 200);
  assert.equal(w.body.nothing, true);
  assert.equal(w.body.version, since);
  assert.equal(typeof w.body.serverNow, 'number');
  assert.ok(Date.now() - t >= 150);
});
test('a second wait answers the first', async () => {
  const j = await post('join', { name: 'Dee' });
  const since = room.version;
  const t = Date.now();
  const first = wait(since, j.body.token);
  await new Promise((r) => setTimeout(r, 20));
  const second = wait(since, j.body.token);
  const a = await first;
  assert.ok(Date.now() - t < 150, 'first answered before the hold');
  assert.equal(a.status, 200);
  assert.equal(a.body.version, since);
  assert.ok(Array.isArray(a.body.players));
  assert.equal((await second).status, 200);
});
test('waits and messages with bad tokens are refused', async () => {
  const fake = 'a'.repeat(32);
  assert.equal((await wait(0, fake)).status, 403);
  assert.equal((await wait(0, 'nope')).status, 403);
  assert.equal((await post('enter', { token: fake, title: 'X', trips: 0 })).status, 403);
  const j = await post('join', { name: 'Eve' });
  assert.equal((await wait('x', j.body.token)).status, 400);
  assert.equal((await post('enter', { token: j.body.token, title: '', trips: 0 })).status, 400);
  room.remove(j.body.id);
  assert.equal((await post('enter', { token: j.body.token, title: 'X', trips: 0 })).status, 403);
  assert.equal((await wait(0, j.body.token)).status, 403);
});
test('oversized and malformed bodies, unknown types', async () => {
  assert.equal((await raw('POST', '/room/join', 'x'.repeat(3000))).status, 413);
  assert.equal((await raw('POST', '/room/join', 'nope')).status, 400);
  assert.equal((await raw('POST', '/room/explode', '{}')).status, 404);
  assert.equal((await raw('POST', '/room/constructor', '{}')).status, 404);
  assert.equal((await raw('GET', '/room/join')).status, 404);
});
test('flooding a token gets 429 (sliding window, controlled clock)', async (t) => {
  const t0 = 1_000_000_996; // first five at ...996-...1000: across a whole second
  let clock = t0;
  const r4 = createRoom();
  const s4 = createPublicServer(r4, { distDir: 'test/fixtures/site', holdMs: 200, now: () => clock });
  t.after(() => s4.close());
  await new Promise((r) => s4.listen(0, '127.0.0.1', r));
  const at = s4.address().port;
  const { token } = r4.join('Fay', clock);
  const enter = (i) => raw('POST', '/room/enter', JSON.stringify({ token, title: `T${i}`, trips: i }), at);
  for (let i = 0; i < 5; i++) {
    clock = t0 + i;
    assert.equal((await enter(i)).status, 200, `message ${i}`);
  }
  assert.equal((await enter(5)).status, 429); // a fixed bucket would have reset at ...000
  clock = t0 + 999; // 999 ms after the first message
  assert.equal((await enter(6)).status, 429);
  clock = t0 + 1000; // the first message has left the window: one slot frees
  assert.equal((await enter(7)).status, 200);
  assert.equal((await enter(8)).status, 429); // the second is still inside (999 ms)
  clock = t0 + 1001;
  assert.equal((await enter(9)).status, 200);
});
test('ten messages at once: five pass, five get 429', async (t) => {
  const clock = 2_000_000_000; // fixed: every message lands at the same instant
  const r5 = createRoom();
  const s5 = createPublicServer(r5, { distDir: 'test/fixtures/site', holdMs: 200, now: () => clock });
  t.after(() => s5.close());
  await new Promise((r) => s5.listen(0, '127.0.0.1', r));
  const at = s5.address().port;
  const { token } = r5.join('Hal', clock);
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    raw('POST', '/room/enter', JSON.stringify({ token, title: `T${i}`, trips: i }), at)));
  assert.equal(all.filter((r) => r.status === 200).length, 5);
  assert.equal(all.filter((r) => r.status === 429).length, 5);
});
test('files are served from memory with the right bytes, HEAD without a body', async () => {
  const want = readFileSync('test/fixtures/site/index.html');
  const g = await raw('GET', '/index.html');
  assert.equal(g.text, want.toString('utf8'));
  assert.equal(Number(g.headers['content-length']), want.length);
  const h = await raw('HEAD', '/index.html');
  assert.equal(h.status, 200);
  assert.equal(Number(h.headers['content-length']), want.length);
  assert.equal(h.text, '');
});
test('names come back exactly as plain text', async () => {
  const j = await post('join', { name: '<b>x</b>' });
  const w = await wait(0, j.body.token);
  assert.match(w.headers['content-type'], /^application\/json/);
  assert.equal(w.body.players.find((p) => p.id === j.body.id).name, '<b>x</b>');
});
test('a full room answers 409', async () => {
  const r2 = createRoom({ maxPlayers: 2 });
  const s2 = createPublicServer(r2, { distDir: 'test/fixtures/site', holdMs: 200 });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));
  const p2 = s2.address().port;
  const join = (name) => new Promise((resolve, reject) => {
    const body = JSON.stringify({ name });
    const req = http.request({ host: '127.0.0.1', port: p2, method: 'POST', path: '/room/join', headers: { 'Content-Length': body.length, Connection: 'close' } }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(t) }));
    });
    req.on('error', reject);
    req.end(body);
  });
  assert.equal((await join('A')).status, 200);
  assert.deepEqual(await join('B'), { status: 409, body: { error: 'full' } });
  await new Promise((r) => s2.close(r));
});
test('closing the server answers held waits', async () => {
  const r3 = createRoom();
  const s3 = createPublicServer(r3, { distDir: 'test/fixtures/site', holdMs: 60000 });
  await new Promise((r) => s3.listen(0, '127.0.0.1', r));
  const { token } = r3.join('Gus', Date.now());
  const held = new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: s3.address().port, path: `/room/wait?since=${r3.version}&token=${token}` }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
  await new Promise((r) => setTimeout(r, 30));
  const t = Date.now();
  await new Promise((r) => s3.close(r));
  assert.equal(await held, 200);
  assert.ok(Date.now() - t < 1000);
});

test('joins: at most 2 accepted a second, whoever sends them (sliding window, controlled clock)', async (t) => {
  const t0 = 3_000_000_000;
  let clock = t0;
  const r6 = createRoom();
  const s6 = createPublicServer(r6, { distDir: 'test/fixtures/site', holdMs: 200, now: () => clock });
  t.after(() => s6.close());
  await new Promise((r) => s6.listen(0, '127.0.0.1', r));
  const at = s6.address().port;
  const join = (name) => raw('POST', '/room/join', JSON.stringify({ name }), at);
  assert.equal((await join('A')).status, 200);
  clock = t0 + 500;
  assert.equal((await join('B')).status, 200);
  assert.equal((await join('C')).status, 429);
  clock = t0 + 999;
  assert.equal((await join('C')).status, 429);
  clock = t0 + 1000; // the first has left the window
  assert.equal((await join('C')).status, 200);
  assert.equal((await join('D')).status, 429);
});

test('waits have a per-token limit: the 4th in a second gets 429 (controlled clock)', async (t) => {
  const t0 = 4_000_000_000;
  let clock = t0;
  const r7 = createRoom();
  const s7 = createPublicServer(r7, { distDir: 'test/fixtures/site', holdMs: 200, now: () => clock });
  t.after(() => s7.close());
  await new Promise((r) => s7.listen(0, '127.0.0.1', r));
  const at = s7.address().port;
  const a = r7.join('Ida', clock).token;
  const b = r7.join('Jo', clock).token;
  const w = (token) => raw('GET', `/room/wait?since=0&token=${token}`, undefined, at); // behind the times: answers at once
  for (let i = 0; i < 3; i++) {
    clock = t0 + i * 100;
    assert.equal((await w(a)).status, 200, `wait ${i}`);
  }
  clock = t0 + 300;
  const fourth = await w(a);
  assert.equal(fourth.status, 429);
  assert.deepEqual(fourth.body, { error: 'too many messages' });
  assert.equal((await w(b)).status, 200); // another token is not affected
  clock = t0 + 1000; // the first has left the window
  assert.equal((await w(a)).status, 200);
  // a made-up token is refused before it is counted
  assert.equal((await w('c'.repeat(32))).status, 403);
});

test('waits and messages have separate limits', async (t) => {
  const t0 = 5_000_000_000;
  let clock = t0;
  const r8 = createRoom();
  const s8 = createPublicServer(r8, { distDir: 'test/fixtures/site', holdMs: 200, now: () => clock });
  t.after(() => s8.close());
  await new Promise((r) => s8.listen(0, '127.0.0.1', r));
  const at = s8.address().port;
  const a = r8.join('Ida', clock).token;
  const w = () => raw('GET', `/room/wait?since=0&token=${a}`, undefined, at);
  const enter = () => raw('POST', '/room/enter', JSON.stringify({ token: a, title: 'Dog', trips: 1 }), at);
  for (let i = 0; i < 3; i++) assert.equal((await w()).status, 200, `wait ${i}`);
  for (let i = 0; i < 5; i++) assert.equal((await enter()).status, 200, `enter ${i}`);
  assert.equal((await w()).status, 429);
  assert.equal((await enter()).status, 429);
  clock = t0 + 1000;
  assert.equal((await w()).status, 200);
  assert.equal((await enter()).status, 200);
});

test("a removed player's counts are dropped", async (t) => {
  const { createRoomRoutes } = await import('../tools/race-server/public-door.js');
  const r9 = createRoom();
  const actions = new Map([['remove', (room, v) => (room.remove(v.id) ? { status: 200, body: { ok: true } } : { status: 400, body: { error: 'cannot remove' } })]]);
  const routes = createRoomRoutes(r9, { holdMs: 200, actions });
  const s9 = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (!(await routes.handle(req, res, u.pathname, u.searchParams))) res.end();
  });
  t.after(() => { routes.close(); s9.close(); s9.closeAllConnections(); });
  await new Promise((r) => s9.listen(0, '127.0.0.1', r));
  const at = s9.address().port;
  const { token, id } = r9.join('Ida', Date.now());
  assert.equal((await raw('GET', `/room/wait?since=0&token=${token}`, undefined, at)).status, 200);
  assert.deepEqual(routes.windowSizes(), { messages: 0, waits: 1 });
  assert.equal((await raw('POST', '/room/remove', JSON.stringify({ id }), at)).status, 200);
  assert.deepEqual(routes.windowSizes(), { messages: 0, waits: 0 });
  // the removed token is refused and never counted again
  assert.equal((await raw('GET', `/room/wait?since=0&token=${token}`, undefined, at)).status, 403);
  assert.deepEqual(routes.windowSizes(), { messages: 0, waits: 0 });
});

test('bonus: a finished guest reports a count that shows in the snapshot; a bad count gets 400', async (t) => {
  const rb = createRoom();
  const sb = createPublicServer(rb, { distDir: 'test/fixtures/site', holdMs: 200 });
  t.after(() => sb.close());
  await new Promise((r) => sb.listen(0, '127.0.0.1', r));
  const at = sb.address().port;
  const send = (type, body) => raw('POST', `/room/${type}`, JSON.stringify(body), at);
  const j = await send('join', { name: 'Ann' });
  rb.publish({ start: 'Cat', goal: 'Dog', trips: 1, routes: 1, level: 'easy', w: '' });
  rb.start(0); // started long ago, so finishing now is allowed
  assert.equal((await send('finish', { token: j.body.token, trips: 1 })).status, 200);
  const ok = await send('bonus', { token: j.body.token, count: 2 });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { ok: true });
  assert.equal(rb.snapshot(Date.now()).players[0].bonus, 2);
  assert.equal((await send('bonus', { token: j.body.token, count: -1 })).status, 400);
});

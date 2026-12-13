import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { makeTestGraph } from '../tools/race-server/search.js';
import { createServer } from '../tools/race-server/server.js';
import { createRoom } from '../tools/race-server/room.js';

const g = makeTestGraph([['A', 'B'], ['B', 'E']]);
const RACE = { start: 'A', goal: 'E', trips: 2, routes: 1, level: 'easy', w: '' };
let room;
let server;
let port;
before(async () => {
  room = createRoom();
  server = createServer(g, { distDir: 'test/fixtures/site', room, holdMs: 200 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => server.close());

// Raw request so Host and Origin can be set (fetch won't set Host).
// JSON bodies go out as application/json unless headers say otherwise.
function raw(method, path, body = null, extra = {}) {
  return new Promise((resolve, reject) => {
    const headers = { Connection: 'close' };
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    Object.assign(headers, extra);
    for (const k of Object.keys(headers)) if (headers[k] === undefined) delete headers[k];
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const json = res.headers['content-type']?.includes('json');
        resolve({ status: res.statusCode, headers: res.headers, body: json ? JSON.parse(text) : text });
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}
const post = (type, body, extra) => raw('POST', `/room/${type}`, JSON.stringify(body), extra);

test('a rebinding Host is refused', async () => assert.equal((await raw('GET', '/api/info', null, { Host: 'evil.com' })).status, 403));

test('the Host guard covers every path and needs this server\'s own port', async () => {
  for (const host of ['evil.com', `evil.com:${port}`, 'localhost', '127.0.0.1', `localhost:${port + 1}`,
    `127.0.0.1:${port}.evil.com`, `[::1]:${port}`, `0.0.0.0:${port}`]) {
    for (const path of ['/api/info', '/', '/index.html', '/room/info', `/room/wait?since=0&token=${'0'.repeat(32)}`]) {
      assert.equal((await raw('GET', path, null, { Host: host })).status, 403, `${host} ${path}`);
    }
    assert.equal((await post('start', {}, { Host: host })).status, 403, host);
  }
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `LOCALHOST:${port}`]) {
    assert.equal((await raw('GET', '/api/info', null, { Host: host })).status, 200, host);
    assert.equal((await raw('GET', '/', null, { Host: host })).status, 200, host);
  }
});

test('host actions refuse text/plain and foreign origins', async () => {
  assert.equal((await raw('POST', '/room/start', '{}', { 'Content-Type': 'text/plain' })).status, 403);
  assert.equal((await raw('POST', '/room/start', '{}', { 'Content-Type': 'application/json', Origin: 'https://evil.com' })).status, 403);
});

test('host actions need JSON and, if sent, this server\'s own origin', async () => {
  for (const type of ['host-join', 'publish', 'start', 'remove']) {
    const body = JSON.stringify({ name: 'Ed', race: RACE, id: 99 });
    for (const ct of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', undefined]) {
      assert.equal((await raw('POST', `/room/${type}`, body, { 'Content-Type': ct })).status, 403, `${type} ${ct}`);
    }
    for (const origin of ['https://evil.com', 'null', `http://localhost:${port + 1}`, `https://localhost:${port}`,
      `http://evil.com:${port}`, `http://localhost:${port}.evil.com`]) {
      assert.equal((await raw('POST', `/room/${type}`, body, { Origin: origin })).status, 403, `${type} ${origin}`);
    }
  }
  // Allowed: this server's own origin, and JSON with a charset.
  assert.equal((await post('host-join', { name: 'Ed' }, { Origin: `http://localhost:${port}` })).status, 200);
  assert.equal((await post('host-join', { name: 'Ed' }, { Origin: `http://127.0.0.1:${port}` })).status, 200);
  assert.equal((await post('host-join', { name: 'Ed' }, { 'Content-Type': 'application/json; charset=utf-8' })).status, 200);
});

test('the host can publish and start', async () => {
  const fresh = createRoom();
  const s = createServer(g, { distDir: 'test/fixtures/site', room: fresh, holdMs: 200 });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  const send = (type, body) => new Promise((resolve, reject) => {
    const text = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: p, method: 'POST', path: `/room/${type}`,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), Origin: `http://localhost:${p}`, Connection: 'close' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
    });
    req.on('error', reject);
    req.end(text);
  });
  try {
    assert.deepEqual(await send('start', {}), { status: 400, body: { error: 'no race' } });
    const joined = await send('host-join', { name: 'Ed' });
    assert.equal(joined.status, 200);
    assert.match(joined.body.token, /^[0-9a-f]{32}$/);
    assert.equal((await send('publish', { race: { ...RACE, extra: 'dropped' } })).status, 200);
    assert.deepEqual(fresh.snapshot(0).race, RACE);
    assert.equal((await send('publish', { race: { start: 'A' } })).status, 400);
    const started = await send('start', {});
    assert.equal(started.status, 200);
    assert.equal(typeof started.body.startsAt, 'number');
    assert.equal(fresh.snapshot(0).startsAt, started.body.startsAt);
  } finally {
    await new Promise((r) => s.close(r));
  }
});

test('the host plays with the guest messages, and waits like a guest', async () => {
  const { body: { token } } = await post('host-join', { name: 'Ed' });
  assert.equal((await post('enter', { token, title: 'B', trips: 1 })).status, 200);
  const r = await raw('GET', `/room/wait?since=0&token=${token}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.players.find((x) => x.host).article, 'B');
  assert.equal((await post('enter', { token: 'f'.repeat(32), title: 'B', trips: 1 })).status, 403);
  // Joining as a guest is the public door's job only.
  assert.equal((await post('join', { name: 'Ana' })).status, 404);
});

test('remove refuses the host and removes a guest', async () => {
  const { body: host } = await post('host-join', { name: 'Ed' });
  assert.deepEqual((await post('remove', { id: host.id })).body, { error: 'cannot remove' });
  assert.equal((await post('remove', { id: host.id })).status, 400);
  assert.equal((await post('remove', { id: 123456 })).status, 400);
  const guest = room.join('Ana', Date.now());
  assert.deepEqual(await post('remove', { id: guest.id }).then((r) => [r.status, r.body]), [200, { ok: true }]);
  assert.equal((await post('enter', { token: guest.token, title: 'B', trips: 1 })).status, 403);
  assert.equal((await post('enter', { token: host.token, title: 'B', trips: 1 })).status, 200);
});

test('/room/info shows the invite only here', async () => {
  room.invite = 'https://x.trycloudflare.com/';
  const r = await raw('GET', '/room/info');
  assert.deepEqual(r.body, { room: true, host: true, invite: 'https://x.trycloudflare.com/' });
  const { body: { token } } = await post('host-join', { name: 'Ed' });
  const w = await raw('GET', `/room/wait?since=0&token=${token}`);
  assert.ok(!JSON.stringify(w.body).includes('trycloudflare'));
  room.invite = null;
});

test('the link-map tools still answer on the private door with a room', async () => {
  assert.deepEqual((await raw('GET', '/api/lookup?title=a')).body, { title: 'A' });
});

test('closing the server answers held waits', async () => {
  const r2 = createRoom();
  const s = createServer(g, { distDir: 'test/fixtures/site', room: r2, holdMs: 60000 });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  const { token } = r2.hostJoin('Ed', Date.now());
  // The server holds the wait inside its request handler, which runs before this
  // listener: once 'request' fires, the wait is held (no guessing how long that takes).
  const arrived = new Promise((r) => s.once('request', r));
  const pending = fetch(`http://127.0.0.1:${p}/room/wait?since=${r2.version}&token=${token}`).then((res) => res.json());
  await arrived;
  await new Promise((r) => s.close(r));
  assert.equal((await pending).nothing, true);
});

test('a request with no Host at all is refused', async () => {
  for (const line of ['GET /api/info HTTP/1.0', 'GET /api/info HTTP/1.1']) {
    const text = await new Promise((resolve, reject) => {
      const sock = net.connect(port, '127.0.0.1', () => sock.write(`${line}\r\nConnection: close\r\n\r\n`));
      let out = '';
      sock.on('data', (c) => { out += c; });
      sock.on('end', () => resolve(out));
      sock.on('error', reject);
    });
    assert.match(text, /^HTTP\/1\.1 (400|403) /, line);
  }
});

test('cross-site requests are refused; same-origin, same-site, none and absent pass', async () => {
  assert.equal((await raw('GET', '/api/random?level=easy', null, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await raw('GET', '/room/info', null, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await post('start', {}, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  for (const site of ['same-origin', 'same-site', 'none', undefined]) {
    assert.equal((await raw('GET', '/api/info', null, { 'Sec-Fetch-Site': site })).status, 200, String(site));
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hideRoute } from '../src/race.js';
import { ROOM_SIZE, findRoom, roomRace, raceFromRoom, serverOffset, createRoomClient } from '../src/room-client.js';

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

// A fetch that answers from a queue; an empty queue holds the request open.
// An item is { status, json } (json null = an HTML page) or { throws: true }.
function fakeFetch(queue = []) {
  const calls = [];
  const fn = (url, opts = {}) => {
    calls.push({ url, opts });
    const item = queue.shift();
    if (!item) {
      return new Promise((_, reject) => {
        opts.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    }
    if (item.throws) return Promise.reject(new TypeError('network'));
    return Promise.resolve({
      status: item.status,
      ok: item.status >= 200 && item.status < 300,
      json: () => (item.json === null ? Promise.reject(new SyntaxError('html')) : Promise.resolve(item.json)),
    });
  };
  fn.calls = calls;
  fn.queue = queue;
  return fn;
}
const fakeSleep = () => { const waits = []; const fn = (ms) => { waits.push(ms); return Promise.resolve(); }; fn.waits = waits; return fn; };
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const make = (queue, extra = {}) => {
  const fetch = fakeFetch(queue);
  const sleep = fakeSleep();
  const storage = memory();
  const client = createRoomClient({ fetch, storage, sleep, now: () => 1000, ...extra });
  return { fetch, sleep, storage, client };
};
const snap = (version, extra = {}) => ({ status: 200, json: { version, serverNow: 1500, players: [], ...extra } });

test('ROOM_SIZE is eight', () => assert.equal(ROOM_SIZE, 8));

test("findRoom: the friends' door, the host's door, and no room", async () => {
  assert.deepEqual(await findRoom(fakeFetch([{ status: 200, json: { room: true } }])), { room: true, host: false, invite: null });
  const host = { room: true, host: true, invite: 'https://x.trycloudflare.com' };
  assert.deepEqual(await findRoom(fakeFetch([{ status: 200, json: host }])), host);
  assert.equal(await findRoom(fakeFetch([{ status: 404, json: null }])), null);
  assert.equal(await findRoom(fakeFetch([{ throws: true }])), null);
  assert.equal(await findRoom(fakeFetch([{ status: 200, json: { room: false } }])), null);
  const f = fakeFetch([{ status: 200, json: { room: true } }]);
  await findRoom(f);
  assert.equal(f.calls[0].url, './room/info');
  assert.equal(f.calls[0].opts.cache, 'no-store');
});

test('findRoom gives up on a timeout', async () => {
  assert.equal(await findRoom(fakeFetch([]), 5), null); // fetch never answers
});

test('roomRace and raceFromRoom carry a race there and back', () => {
  const route = ['Tea', 'Milk', 'Coffee'];
  const r = roomRace({ start: 'Tea', goal: 'Coffee', trips: 2, routes: 5, level: 'easy', route });
  assert.equal(r.w, hideRoute(route));
  assert.deepEqual(raceFromRoom(r).route, route);
  assert.equal(r.level, 'easy');
  const daily = roomRace({ start: 'A', goal: 'B', trips: 1, routes: 2, w: 'abc' });
  assert.equal(daily.w, 'abc');
  assert.equal(daily.level, null);
});

test('serverOffset takes the largest sample', () => {
  assert.equal(serverOffset([-40, 10, 3]), 10);
  assert.equal(serverOffset([]), 0);
});

test('a friend joins, the token is kept, and the first snapshot arrives', async () => {
  const body = { version: 4, serverNow: 1500, players: [] };
  const { fetch, storage, client } = make([{ status: 200, json: { token: 'tok1', id: 3 } }, { status: 200, json: body }]);
  const got = [];
  client.onSnapshot((s) => got.push(s));
  assert.deepEqual(await client.join('Sam'), { ok: true });
  assert.deepEqual(JSON.parse(storage.getItem('wm-room')), { token: 'tok1', id: 3 });
  assert.equal(storage.getItem('wm-room-name'), 'Sam');
  assert.equal(client.savedName(), 'Sam');
  assert.deepEqual(client.me(), { token: 'tok1', id: 3 });
  await settle();
  assert.equal(fetch.calls[0].url, './room/join');
  assert.match(fetch.calls[1].url, /since=0&token=tok1/);
  assert.deepEqual(got, [body]);
  assert.equal(client.offset(), 500);
  assert.match(fetch.calls[2].url, /since=4&token=tok1/);
  client.stop();
});

test('"nothing" keeps the version it had', async () => {
  const { fetch, client } = make([
    { status: 200, json: { token: 't', id: 1 } },
    snap(7),
    { status: 200, json: { version: 7, serverNow: 1600, nothing: true } },
    { status: 200, json: { version: 7, serverNow: 1700, nothing: true } },
  ]);
  const got = [];
  client.onSnapshot((s) => got.push(s));
  await client.join('Sam');
  await settle();
  assert.equal(got.length, 1);
  assert.match(fetch.calls[2].url, /since=7&/);
  assert.match(fetch.calls[3].url, /since=7&/);
  assert.match(fetch.calls[4].url, /since=7&/);
  client.stop();
});

test('join answers: full, busy, bad name', async () => {
  for (const [status, error] of [[409, 'full'], [429, 'busy'], [400, 'bad name']]) {
    const { storage, client, fetch } = make([{ status, json: { error: 'x' } }]);
    assert.deepEqual(await client.join('Sam'), { error });
    assert.equal(storage.getItem('wm-room'), null);
    assert.equal(fetch.calls.length, 1);
  }
  assert.deepEqual(await make([{ throws: true }]).client.join('Sam'), { error: 'lost' });
  assert.deepEqual(await make([{ status: 530, json: null }]).client.join('Sam'), { error: 'lost' });
});

test('the host joins through host-join and keeps no token on disk', async () => {
  const { fetch, storage, client } = make([{ status: 200, json: { token: 'h', id: 0 } }, snap(1)], { host: true });
  assert.deepEqual(await client.join('Host'), { ok: true });
  assert.match(fetch.calls[0].url, /room\/host-join$/);
  assert.equal(storage.getItem('wm-room'), null);
  assert.equal(storage.getItem('wm-room-name'), 'Host');
  assert.deepEqual(client.me(), { token: 'h', id: 0 });
  await settle();
  assert.match(fetch.calls[1].url, /token=h/);
  assert.equal(client.connect(), false);
  client.stop();
});

test('removed: the loop stops and says so', async () => {
  const { fetch, client } = make([{ status: 200, json: { token: 't', id: 1 } }, { status: 403, json: { error: 'removed' } }, snap(9)]);
  const states = [];
  client.onStatus((s) => states.push(s));
  await client.join('Sam');
  await settle();
  assert.deepEqual(states, ['removed']);
  assert.equal(fetch.calls.length, 2);
});

test('a restarted server forgets the token: back to joining', async () => {
  const { fetch, storage, client } = make([{ status: 200, json: { token: 't', id: 1 } }, { status: 403, json: { error: 'unknown' } }, snap(9)]);
  const states = [];
  client.onStatus((s) => states.push(s));
  await client.join('Sam');
  await settle();
  assert.deepEqual(states, ['unknown']);
  assert.equal(storage.getItem('wm-room'), null);
  assert.equal(client.savedName(), 'Sam');
  assert.equal(client.connect(), false);
  assert.equal(fetch.calls.length, 2);
});

test('the tunnel goes away: lost after 3 failures, retried every 2 s, found again', async () => {
  const { sleep, client } = make([
    { status: 200, json: { token: 't', id: 1 } },
    { status: 530, json: null }, { throws: true }, { status: 530, json: null },
    snap(2),
  ], { minGapMs: 0 });
  const states = [];
  const got = [];
  client.onStatus((s) => { states.push(s); got.push(['status', s]); });
  client.onSnapshot((s) => got.push(['snap', s.version]));
  await client.join('Sam');
  await settle();
  assert.deepEqual(states, ['lost', 'ok']);
  assert.deepEqual(sleep.waits, [2000, 2000, 2000]);
  assert.deepEqual(got, [['status', 'lost'], ['status', 'ok'], ['snap', 2]]);
  client.stop();
});

test('429 and 400 waits sleep before asking again', async () => {
  const { sleep, fetch, client } = make([{ status: 200, json: { token: 't', id: 1 } }, { status: 429, json: { error: 'busy' } }, { status: 400, json: { error: 'bad' } }]);
  await client.join('Sam');
  await settle();
  assert.deepEqual(sleep.waits, [2000, 2000]);
  assert.equal(fetch.calls.length, 4);
  client.stop();
});

test('connect: a friend with a stored identity starts waiting', async () => {
  const { fetch, storage, client } = make([snap(1)]);
  storage.setItem('wm-room', JSON.stringify({ token: 'old', id: 2 }));
  assert.equal(client.connect(), true);
  await settle();
  assert.match(fetch.calls[0].url, /since=0&token=old/);
  client.stop();
});

test('stop ends the loop after the current request', async () => {
  const { fetch, client } = make([{ status: 200, json: { token: 't', id: 1 } }, snap(1), snap(2)]);
  await client.join('Sam');
  client.stop();
  await settle();
  assert.ok(fetch.calls.length <= 2);
});

test('messages go out one at a time, in order', async () => {
  const calls = [];
  const resolvers = [];
  const fetch = (url, opts) => { calls.push({ url, opts }); return new Promise((r) => resolvers.push(r)); };
  const client = createRoomClient({ fetch, storage: memory(), sleep: fakeSleep() });
  const a = client.send('publish', { race: { start: 'A' } });
  const b = client.send('start', {});
  await settle();
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /room\/publish$/);
  resolvers[0]({ status: 200, json: async () => ({ ok: true }) });
  assert.deepEqual(await a, { status: 200, body: { ok: true } });
  await settle();
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /room\/start$/);
  resolvers[1]({ status: 409, json: async () => ({ error: 'no' }) });
  assert.deepEqual(await b, { status: 409, body: { error: 'no' } });
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { race: { start: 'A' } });
});

test('a failed message resolves status 0 and the next still goes', async () => {
  const f = fakeFetch([{ throws: true }, { status: 200, json: { ok: true } }]);
  const client = createRoomClient({ fetch: f, storage: memory(), sleep: fakeSleep() });
  const a = client.send('enter', {});
  const b = client.send('finish', {});
  assert.deepEqual(await a, { status: 0, body: null });
  assert.deepEqual(await b, { status: 200, body: { ok: true } });
});

// A fetch whose answers the test controls: each call waits for resolve(index, item).
function heldFetch() {
  const calls = [];
  const pending = [];
  const fn = (url, opts = {}) => {
    calls.push({ url, opts });
    return new Promise((resolve) => pending.push(resolve));
  };
  fn.calls = calls;
  fn.answer = (i, { status, json }) => pending[i]({ status, ok: status < 300, json: () => Promise.resolve(json) });
  return fn;
}

test('join again after stop, while the first wait is still held: waiting carries on', async () => {
  const fetch = heldFetch();
  const client = createRoomClient({ fetch, storage: memory(), sleep: fakeSleep(), now: () => 1000 });
  const got = [];
  client.onSnapshot((s) => got.push(s.version));
  const j1 = client.join('Sam');
  fetch.answer(0, { status: 200, json: { token: 'A', id: 1 } });
  await j1;
  await settle(); // wait #1 (index 1) is held
  client.stop();
  const j2 = client.join('Sam');
  await settle();
  fetch.answer(2, { status: 200, json: { token: 'B', id: 2 } });
  await j2;
  fetch.answer(1, { status: 200, json: { version: 3, serverNow: 1000 } });
  await settle();
  assert.deepEqual(got, [3]);
  assert.match(fetch.calls[3].url, /since=3&token=B/);
  client.stop();
});

test('a 403 for a token that is no longer current is ignored', async () => {
  const fetch = heldFetch();
  const storage = memory();
  const client = createRoomClient({ fetch, storage, sleep: fakeSleep(), now: () => 1000 });
  const states = [];
  client.onStatus((s) => states.push(s));
  const j1 = client.join('Sam');
  fetch.answer(0, { status: 200, json: { token: 'A', id: 1 } });
  await j1;
  await settle(); // wait for A held at index 1
  const j2 = client.join('Sam2');
  await settle();
  fetch.answer(2, { status: 200, json: { token: 'B', id: 2 } });
  await j2;
  fetch.answer(1, { status: 403, json: { error: 'unknown' } });
  await settle();
  assert.deepEqual(states, []);
  assert.deepEqual(JSON.parse(storage.getItem('wm-room')), { token: 'B', id: 2 });
  assert.match(fetch.calls[3].url, /token=B/);
  client.stop();
});

test('a wait answered with the version it already had (another tab took over the token): no snapshot, sleep 2 s', async () => {
  const { sleep, fetch, client } = make([
    { status: 200, json: { token: 't', id: 1 } },
    snap(5),
    snap(5), // the server replaced this wait with another tab's
    snap(4), // older still: also not news
    snap(6),
  ], { minGapMs: 0 });
  const got = [];
  client.onSnapshot((s) => got.push(s.version));
  await client.join('Sam');
  await settle();
  assert.deepEqual(got, [5, 6]);
  assert.deepEqual(sleep.waits, [2000, 2000]);
  assert.match(fetch.calls[3].url, /since=5&/);
  assert.match(fetch.calls[4].url, /since=5&/);
  client.stop();
});

test('two tabs on one token: the server answers the older wait when a newer one comes, and the fetches stay bounded', async () => {
  // A fake server holding one wait per token, like the real one.
  const version = 5;
  let held = null;
  let fetches = 0;
  const fetch = (url) => {
    fetches += 1;
    if (fetches > 200) return new Promise(() => {}); // a runaway: stop answering so the test can end
    const since = Number(new URL(url, 'http://x/').searchParams.get('since'));
    const json = { version, serverNow: 1000, players: [] };
    const res = { status: 200, ok: true, json: () => Promise.resolve(json) };
    return new Promise((resolve) => setImmediate(() => {
      if (version > since) return resolve(res);
      if (held) held(res); // the newer wait answers the older one with the snapshot
      held = resolve;
    }));
  };
  const storage = memory();
  storage.setItem('wm-room', JSON.stringify({ token: 'shared', id: 1 }));
  const sleeps = [];
  const sleep = (ms) => new Promise((r) => sleeps.push({ ms, r }));
  const a = createRoomClient({ fetch, storage, sleep, now: () => 1000, minGapMs: 0 });
  const b = createRoomClient({ fetch, storage, sleep, now: () => 1000, minGapMs: 0 });
  a.connect();
  b.connect();
  for (let i = 0; i < 20; i++) await settle();
  assert.ok(fetches <= 5, `fetches: ${fetches}`);
  assert.equal(sleeps.length, 1);
  assert.equal(sleeps[0].ms, 2000);
  // Each round of sleeping lets one more wait through, no more.
  for (let round = 0; round < 3; round++) {
    sleeps.shift().r();
    for (let i = 0; i < 20; i++) await settle();
    assert.equal(sleeps.length, 1);
  }
  assert.ok(fetches <= 8, `fetches: ${fetches}`);
  a.stop();
  b.stop();
});

// ---- Multiplayer Part 3, Task 2: reports and spacing ----
const withIdentity = (queue, extra = {}) => {
  const fetch = fakeFetch(queue);
  const sleep = fakeSleep();
  const storage = memory();
  storage.setItem('wm-room', JSON.stringify({ token: 'tok', id: 1 }));
  const client = createRoomClient({ fetch, storage, sleep, now: () => 1000, ...extra });
  return { fetch, sleep, storage, client };
};

test('report adds the token and goes in order', async () => {
  const { fetch, client } = withIdentity([{ status: 200, json: { ok: true } }, { status: 200, json: { ok: true } }]);
  const a = client.report('enter', { title: 'Tea', trips: 1 });
  const b = client.report('finish', { trips: 1 });
  assert.deepEqual(await a, { status: 200, body: { ok: true } });
  await b;
  assert.match(fetch.calls[0].url, /room\/enter$/);
  assert.match(fetch.calls[1].url, /room\/finish$/);
  assert.deepEqual(JSON.parse(fetch.calls[0].opts.body), { title: 'Tea', trips: 1, token: 'tok' });
  assert.deepEqual(JSON.parse(fetch.calls[1].opts.body), { trips: 1, token: 'tok' });
});

test('a refused report is tried again after 1 s, in order', async () => {
  const { fetch, sleep, client } = withIdentity([
    { status: 429, json: { error: 'slow' } }, { status: 200, json: { ok: 1 } }, { status: 200, json: { ok: 2 } },
  ]);
  const a = client.report('enter', { title: 'Tea', trips: 1 });
  const b = client.report('finish', { trips: 1 });
  assert.deepEqual(await a, { status: 200, body: { ok: 1 } });
  assert.deepEqual(await b, { status: 200, body: { ok: 2 } });
  assert.deepEqual(sleep.waits, [1000]);
  assert.deepEqual(fetch.calls.map((c) => c.url.split('/').pop()), ['enter', 'enter', 'finish']);
});

test('a report gives up after 5 tries', async () => {
  const { fetch, sleep, client } = withIdentity(Array.from({ length: 8 }, () => ({ status: 429, json: { error: 'slow' } })));
  const r = await client.report('enter', { title: 'Tea', trips: 1 });
  assert.equal(r.status, 429);
  assert.equal(fetch.calls.length, 5);
  assert.deepEqual(sleep.waits, [1000, 1000, 1000, 1000]);
});

test('a report answered 0 (network failure) then 200 is retried', async () => {
  const { fetch, sleep, client } = withIdentity([{ throws: true }, { status: 200, json: { ok: 1 } }]);
  assert.deepEqual(await client.report('finish', {}), { status: 200, body: { ok: 1 } });
  assert.equal(fetch.calls.length, 2);
  assert.deepEqual(sleep.waits, [1000]);
});

test('a report answered 503 then 200 is retried', async () => {
  const { fetch, client } = withIdentity([{ status: 503, json: null }, { status: 200, json: { ok: 1 } }]);
  assert.equal((await client.report('finish', {})).status, 200);
  assert.equal(fetch.calls.length, 2);
});

test('a 403 or 400 report is not retried', async () => {
  const { fetch, client } = withIdentity([{ status: 403, json: { error: 'x' } }, { status: 400, json: { error: 'bad' } }]);
  assert.equal((await client.report('finish', {})).status, 403);
  assert.equal((await client.report('enter', {})).status, 400);
  assert.equal(fetch.calls.length, 2);
});

test('a hung request is aborted after postTimeoutMs and the report retries', async () => {
  const { fetch, client } = withIdentity([null, { status: 200, json: { ok: 1 } }], { postTimeoutMs: 20 });
  assert.deepEqual(await client.report('finish', {}), { status: 200, body: { ok: 1 } });
  assert.equal(fetch.calls.length, 2);
  assert.ok(fetch.calls[0].opts.signal.aborted);
});

test('send times out too, resolving as a network failure without retry', async () => {
  const { fetch, client } = withIdentity([], { postTimeoutMs: 20 });
  assert.deepEqual(await client.send('x', {}), { status: 0, body: null });
  assert.equal(fetch.calls.length, 1);
});

test('a report queued behind a retried one still goes after it', async () => {
  const { fetch, client } = withIdentity([{ status: 503, json: null }, { status: 200, json: {} }, { status: 200, json: {} }]);
  const a = client.report('enter', {});
  const b = client.report('finish', {});
  await a; await b;
  assert.deepEqual(fetch.calls.map((c) => c.url.split('/').pop()), ['enter', 'enter', 'finish']);
});

test('no identity, no report', async () => {
  const { fetch, client } = withIdentity([]);
  client.stop();
  const f = fakeFetch([]);
  const bare = createRoomClient({ fetch: f, storage: memory(), sleep: fakeSleep() });
  assert.deepEqual(await bare.report('enter', { trips: 1 }), { status: 0, body: null });
  assert.equal(f.calls.length, 0);
  assert.equal(fetch.calls.length, 0);
});

// A wait that takes `took` ms of fake time, then answers with the next snapshot.
function timedWaits(tooks) {
  const clock = { t: 1000 };
  let k = 0;
  const fetch = () => {
    const took = tooks[k];
    k += 1;
    if (took === undefined) return new Promise(() => {});
    clock.t += took;
    const version = k;
    return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ version, serverNow: clock.t, players: [] }) });
  };
  const sleeps = [];
  const sleep = (ms) => { sleeps.push(ms); clock.t += ms; return Promise.resolve(); };
  const storage = memory();
  storage.setItem('wm-room', JSON.stringify({ token: 'tok', id: 1 }));
  const client = createRoomClient({ fetch, storage, sleep, now: () => clock.t });
  return { client, sleeps };
}

test('waits are spaced at least 400 ms apart', async () => {
  const { client, sleeps } = timedWaits([30, 30, 30]);
  client.connect();
  await settle();
  client.stop();
  assert.deepEqual(sleeps.slice(0, 3), [370, 370, 370]);
});

test('a hold that already lasted longer than 400 ms adds no sleep', async () => {
  const { client, sleeps } = timedWaits([500, 450, 400]);
  client.connect();
  await settle();
  client.stop();
  assert.deepEqual(sleeps, []);
});

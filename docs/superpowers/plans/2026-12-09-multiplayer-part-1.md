# Multiplayer Part 1: Room Server and Race Night Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The room lives in the race server, reachable by friends only through a locked-down public door and a Cloudflare quick tunnel, started by `npm run race-night`.

**Architecture:** Pure room state (`room.js`) and message checks (`messages.js`) are plain functions with no network. A new public door (`public-door.js`, port 8788) serves an allow-list of game files plus the player room routes; the existing private door (`server.js`, 8787) gains a Host/Origin guard and the host-only room routes. `night.js` starts both doors and `cloudflared`, and prints the invite link. Long-polling: `GET /room/wait?since=N` is held until the room's version passes N or 25 s go by. No game UI yet (Parts 2–4).

**Tech Stack:** Node built-in `http`, `crypto`, `child_process`; node:test. **No new packages.**

**Spec:** docs/superpowers/specs/2026-12-09-multiplayer-design.md (Part 1 of 4)

## Global Constraints

- Top rule: if a feature can't be made safe for the host's PC, drop it.
- No new npm packages. Node built-ins only.
- Public door: game files from a fixed list (everything in `dist/` at start-up, exact path match), GET/HEAD only for files; `/api/*` and host actions don't exist there (404).
- Messages: JSON, at most 2 KB, unknown types rejected, unknown fields ignored. Names 1–20 characters, control characters removed. Titles at most 255 characters. Trips whole numbers 0–10,000.
- Max 8 players. Max 5 messages a second per player token; one waiting request per token (a new one answers the old one at once); at most 40 waiting requests in total; over a limit → 429.
- Tokens: 128-bit random (`crypto.randomBytes(16)` hex). Every player message carries it.
- Private door rejects any `Host` other than `localhost:<port>` / `127.0.0.1:<port>`; host room actions also need `Content-Type: application/json` and, if present, an `Origin` equal to `http://localhost:<port>` or `http://127.0.0.1:<port>`.
- Nothing written to disk. Both doors bind `127.0.0.1`.
- `npm run race` unchanged (private only). `npm run race-night` opens the public door and the tunnel.
- Long-poll hold: 25 s. Countdown: 3 s from Start.
- Race logic stays out of museum.js, geometry.js, textures.js.
- Commits: separate `-m` flags, last `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- A path trick in any spelling (`/..%2f`, `%2e%2e`, `\`, `//`, `/C:/…`, `/dist/../`) → 404, never a file outside the list (Task 3 test).
- A request through the tunnel to `/api/random` or a host route → 404 (Task 3 test).
- A web page in the host's browser posting `text/plain` to a private host route, or a rebinding `Host: evil.com` → refused (Task 4 test).
- Ninth player, or a removed player's old token → refused, room unchanged (Task 2 test).
- A player opening many waiting requests (several tabs) → the older one is answered, never more than one held per token (Task 3 test).

---

### Task 1: Message checks

**Files:**
- Create: `tools/race-server/messages.js`
- Test: `test/messages.test.js`

**Interfaces:**
- Produces:
  - `cleanName(text: any) -> string | null` — trims, removes control characters (`\p{Cc}`), cuts to 20 characters, null if empty or not a string.
  - `checkMessage(type: string, body: any) -> { ok: true, value } | { ok: false, error: string }` for types `join` `{name}`, `enter` `{token, title, trips}`, `finish` `{token, trips}`, `giveup` `{token, at, trips}`, `leave` `{token}`; host types `host-join` `{name}`, `publish` `{race}`, `start` `{}`, `remove` `{id}`. `value` holds only the known fields, cleaned. `race` = `{start, goal, trips, routes, level, w}` with titles ≤ 255, numbers checked, `level` in LEVELS or null, `w` string ≤ 2000.
  - `MAX_BODY = 2048`, `readJson(req) -> Promise<object>` that rejects (`{status: 413}`) past MAX_BODY and (`{status: 400}`) on bad JSON or a non-object.

- [ ] **Step 1: Write the failing tests:**

```js
test('cleanName', () => {
  assert.equal(cleanName('  Sam '), 'Sam');
  assert.equal(cleanName('a\u0000b\nc'), 'abc');
  assert.equal(cleanName('x'.repeat(30)).length, 20);
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName(42), null);
  assert.equal(cleanName('<img src=x onerror=alert(1)>'), '<img src=x onerror=a'); // kept as text, cut to 20
});
test('checkMessage keeps known fields only', () => {
  assert.deepEqual(checkMessage('enter', { token: 'ab', title: 'Japan', trips: 2, extra: 1 }), { ok: true, value: { token: 'ab', title: 'Japan', trips: 2 } });
});
test('checkMessage rejects bad values', () => {
  for (const [type, body] of [
    ['enter', { token: 'ab', title: 'x'.repeat(256), trips: 1 }],
    ['enter', { token: 'ab', title: 'Japan', trips: 1.5 }],
    ['enter', { token: 'ab', title: 'Japan', trips: 10001 }],
    ['enter', { title: 'Japan', trips: 1 }],
    ['join', { name: '' }],
    ['explode', {}],
  ]) assert.equal(checkMessage(type, body).ok, false, type);
});
test('readJson refuses big and broken bodies', async () => {
  const { Readable } = await import('node:stream');
  const req = (text) => Readable.from([Buffer.from(text)]);
  assert.deepEqual(await readJson(req('{"a":1}')), { a: 1 });
  await assert.rejects(readJson(req('x'.repeat(3000))), (e) => e.status === 413);
  await assert.rejects(readJson(req('not json')), (e) => e.status === 400);
  await assert.rejects(readJson(req('[1]')), (e) => e.status === 400);
});
```

- [ ] **Step 2: Run** `node --test test/messages.test.js` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `tools/race-server/messages.js` (LEVELS from tools/race-server/difficulty.js). `readJson` stops reading and destroys the stream once past MAX_BODY.
- [ ] **Step 4: Run** `node --test test/messages.test.js`, then `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** "Multiplayer: message checks".

### Task 2: Room state

**Files:**
- Create: `tools/race-server/room.js`
- Test: `test/room.test.js`

**Interfaces:**
- Consumes: checked values from Task 1.
- Produces `createRoom({ maxPlayers = 8, countdownMs = 3000, leftAfterMs = 60000 } = {})` returning:
  - `version: number` (starts 0; +1 on every change), `onChange(fn)` (called after each change).
  - `join(name, now) -> { token, id } | { error: 'full' }`; `hostJoin(name, now) -> { token, id }` (one host; calling again renames and returns the same).
  - `remove(id) -> boolean` (not the host). A removed token is refused by every later call with `{ error: 'removed' }`.
  - `publish(race)`; `start(now) -> { startsAt } | { error: 'no race' }` (`startsAt = now + countdownMs`; every present player's progress resets; players joined before Start are in the race, later joiners wait).
  - `enter(token, title, trips, now)`, `finish(token, trips, now)` (time = now − startsAt, ignored if before startsAt or already finished/gave up), `giveUp(token, at, trips, now)`, `leave(token)`, `seen(token, now)` (called on every request carrying the token).
  - Each of those returns `{ error: 'unknown' | 'removed' }` for a bad token.
  - `snapshot(now) -> { version, serverNow: now, race, startsAt, players: [{ id, name, host, inRace, status: 'waiting'|'racing'|'finished'|'gave up'|'left', article, trips, time }] }` — never includes tokens. `left` = in the race, not finished/gave up, not seen for `leftAfterMs`.
  - `invite: string | null` (set by night.js; in the snapshot only for the host's door — Task 4).

- [ ] **Step 1: Write the failing tests** (`test/room.test.js`), one per behavior:

```js
test('join gives a token and id; snapshot hides tokens', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  assert.match(a.token, /^[0-9a-f]{32}$/);
  const snap = room.snapshot(0);
  assert.equal(snap.players[0].name, 'Sam');
  assert.ok(!JSON.stringify(snap).includes(a.token));
});
test('ninth player is refused', () => {
  const room = createRoom();
  for (let i = 0; i < 8; i++) room.join(`P${i}`, 0);
  assert.deepEqual(room.join('Nine', 0), { error: 'full' });
  assert.equal(room.snapshot(0).players.length, 8);
});
test('a removed player is refused everywhere', () => {
  const room = createRoom();
  room.hostJoin('Ed', 0);
  const s = room.join('Stranger', 0);
  assert.equal(room.remove(s.id), true);
  assert.deepEqual(room.enter(s.token, 'Japan', 1, 0), { error: 'removed' });
  assert.equal(room.snapshot(0).players.some((p) => p.name === 'Stranger'), false);
});
test('the host cannot be removed', () => {
  const room = createRoom();
  const h = room.hostJoin('Ed', 0);
  assert.equal(room.remove(h.id), false);
});
test('start needs a race; finish time runs from the countdown end', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  assert.deepEqual(room.start(0), { error: 'no race' });
  room.publish({ start: 'Cat', goal: 'Dog', trips: 1, routes: 1, level: 'easy', w: '' });
  assert.deepEqual(room.start(1000), { startsAt: 4000 });
  room.enter(a.token, 'Dog', 1, 9000);
  room.finish(a.token, 1, 9000);
  const p = room.snapshot(9000).players[0];
  assert.equal(p.status, 'finished');
  assert.equal(p.time, 5000);
});
test('a late joiner waits; next Start brings them in and resets everyone', () => { /* join, publish, start, late join → inRace false, status 'waiting'; start again → both inRace, trips 0 */ });
test('left after a minute unseen, back when seen', () => { /* racing player unseen 60001 ms → 'left'; seen → 'racing' */ });
test('version rises on every change and onChange fires', () => { /* join, publish, enter → version 3, three calls */ });
test('bad token → unknown', () => assert.deepEqual(createRoom().enter('nope', 'Japan', 1, 0), { error: 'unknown' }));
```

(The three tests with comments: write their assertions as the comment says.)

- [ ] **Step 2: Run** `node --test test/room.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `tools/race-server/room.js`. Players in a `Map` by token; ids are small counters.
- [ ] **Step 4: Run** `node --test test/room.test.js`, then `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** "Multiplayer: room state".

### Task 3: The public door

**Files:**
- Create: `tools/race-server/public-door.js`
- Test: `test/public-door.test.js` (fixture site: `test/fixtures/site`, as server.test.js uses; add a file `test/fixtures/secret.txt` outside it to try to reach)

**Interfaces:**
- Consumes: `createRoom` (Task 2), `checkMessage`, `readJson` (Task 1).
- Produces `createPublicServer(room, { distDir = 'dist', holdMs = 25000, now = Date.now } = {}) -> http.Server` with:
  - Files: GET/HEAD of exact paths in the allow-list (built once at creation by walking `distDir`; `/` → `/index.html`); everything else 404. Other methods on file paths → 405. Headers: the content type from a small table, `X-Content-Type-Options: nosniff`.
  - `GET /room/info` → `{ room: true }`.
  - `POST /room/join|enter|finish|giveup|leave` → checked with `checkMessage`; join answers `{ token, id }`; others `{ ok: true }` or `{ error }` with 400/403/404. Every reply carrying a token calls `room.seen`.
  - `GET /room/wait?since=N&token=T` → held until `room.version > N` (answer the snapshot) or `holdMs` passes (answer `{ version, serverNow, nothing: true }`). Unknown/removed token → 403.
  - Limits: per token 5 messages a second (429); one held wait per token (a newer one answers the older at once with the current snapshot); 40 held waits in total (429); request bodies via `readJson` (413/400).
  - Everything else (including `/api/*` and host routes) → 404 JSON.

- [ ] **Step 1: Write the failing tests** (start the server on port 0 with `holdMs: 200`), using raw `http.request` where `fetch` would clean the path:

```js
test('serves listed files', async () => assert.equal((await raw('GET', '/')).status, 200));
test('path tricks never reach a file outside the list', async () => {
  for (const p of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..\\secret.txt', '//secret.txt',
    '/C:/Windows/win.ini', '/index.html/../../secret.txt', '/%2e%2e%5csecret.txt'])
    assert.equal((await raw('GET', p)).status, 404, p);
});
test('no setup tools or host actions on the public door', async () => {
  for (const p of ['/api/info', '/api/random?level=easy', '/room/publish', '/room/start', '/room/remove', '/room/host-join'])
    assert.equal((await raw(p.startsWith('/api') ? 'GET' : 'POST', p, '{}')).status, 404, p);
});
test('join, enter, and a wait that answers on change', async () => { /* join → token; wait since current version; enter from another request; wait answers with the player's article */ });
test('wait answers "nothing" after the hold', async () => { /* since = current version, no change → nothing: true */ });
test('a second wait answers the first', async () => { /* two waits same token; first resolves before holdMs */ });
test('oversized and malformed bodies, unknown types', async () => {
  assert.equal((await raw('POST', '/room/join', 'x'.repeat(3000))).status, 413);
  assert.equal((await raw('POST', '/room/join', 'nope')).status, 400);
  assert.equal((await raw('POST', '/room/explode', '{}')).status, 404);
});
test('flooding a token gets 429', async () => { /* 10 enters at once for one token → at least one 429 */ });
test('names come back exactly as plain text', async () => { /* join name '<b>x</b>' → snapshot name '<b>x</b>' (JSON, never HTML) */ });
```

(Tests with comments: write the assertions as the comment says.)

- [ ] **Step 2: Run** `node --test test/public-door.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `tools/race-server/public-door.js`. The allow-list keys are URL paths built from file names (`'/' + relative path with forward slashes`); the request path is compared *before* any decoding, raw `req.url` path part.
- [ ] **Step 4: Run** `node --test test/public-door.test.js`, then `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** "Multiplayer: the public door".

### Task 4: The private door's guard and host routes

**Files:**
- Modify: `tools/race-server/server.js` (`createServer(graph, { distDir, room = null })`)
- Test: `test/server.test.js` (add), `test/private-door.test.js` (new, with a room)

**Interfaces:**
- Consumes: room (Task 2), `checkMessage`/`readJson` (Task 1).
- Produces on the private door:
  - Guard on **every** request: `Host` must be `localhost:<port>` or `127.0.0.1:<port>` (the server's own port) → else 403.
  - With a room: `GET /room/info` → `{ room: true, host: true, invite }`; `GET /room/wait` (same as public, host token); `POST /room/host-join`, `/room/publish`, `/room/start`, `/room/remove`, `/room/enter|finish|giveup|leave` for the host. Host actions (`host-join`, `publish`, `start`, `remove`) need `Content-Type: application/json` and an `Origin`, if sent, equal to `http://localhost:<port>` or `http://127.0.0.1:<port>` → else 403.
  - Without a room (`npm run race`): `/room/*` → 404, as today.

- [ ] **Step 1: Write the failing tests:**

```js
test('a rebinding Host is refused', async () => assert.equal((await raw('GET', '/api/info', null, { Host: 'evil.com' })).status, 403));
test('host actions refuse text/plain and foreign origins', async () => {
  assert.equal((await raw('POST', '/room/start', '{}', { 'Content-Type': 'text/plain' })).status, 403);
  assert.equal((await raw('POST', '/room/start', '{}', { 'Content-Type': 'application/json', Origin: 'https://evil.com' })).status, 403);
});
test('the host can publish and start', async () => { /* host-join, publish race, start → { startsAt } */ });
test('room routes are 404 without a room', async () => { /* createServer(g) without room: POST /room/start → 404 */ });
test('/room/info shows the invite only here', async () => { /* room.invite = 'https://x.trycloudflare.com/' → private info has it */ });
```

- [ ] **Step 2: Run** `node --test test/private-door.test.js test/server.test.js` — Expected: new tests FAIL, old ones PASS.
- [ ] **Step 3: Implement** in `server.js`. Share the wait/limit code with the public door (export a helper from `public-door.js` rather than copying).
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** "Multiplayer: private door guard and host routes".

### Task 5: `npm run race-night` and the tunnel

**Files:**
- Create: `tools/race-server/night.js`
- Modify: `package.json` (`"race-night": "vite build && node --max-old-space-size=8000 tools/race-server/night.js"`), `docs/DESIGN.md` (M7 Part 1 ✓, how to run a race night)
- Test: `test/night.test.js`

**Interfaces:**
- Consumes: `createServer` (Task 4), `createPublicServer` (Task 3), `createRoom` (Task 2).
- Produces: `findInvite(text: string) -> string | null` (first `https://<name>.trycloudflare.com` in cloudflared's output); `findCloudflared() -> string | null` (PATH, then `C:/Program Files (x86)/cloudflared/cloudflared.exe`, then `C:/Program Files/cloudflared/cloudflared.exe`). Ports: private 8787, public 8788. Runs `cloudflared tunnel --url http://127.0.0.1:8788` and sets `room.invite`; prints `Invite link: …`; if cloudflared is missing, prints how to install it (`winget install --id Cloudflare.cloudflared`) and exits without opening the public door. If cloudflared exits, closes the public door and says so.

- [ ] **Step 1: Write the failing tests:**

```js
test('findInvite', () => {
  assert.equal(findInvite('INF |  https://sweet-cat-alpha.trycloudflare.com  |'), 'https://sweet-cat-alpha.trycloudflare.com');
  assert.equal(findInvite('https://evil.com https://x.trycloudflare.com.evil.com'), null);
  assert.equal(findInvite('nothing here'), null);
});
```

- [ ] **Step 2: Run** `node --test test/night.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `night.js` (same `import.meta.url` start pattern as server.js) and the script.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Installing cloudflared needs the owner's OK** (it's a download). Ask; if yes, `winget install --id Cloudflare.cloudflared`. Then run `npm run race-night` in the background. Expected: `Invite link: https://….trycloudflare.com`. Check through the tunnel: the game loads, `/room/info` → `{room:true}`, `/api/info` → 404, `/../package.json` → 404, a join + wait round trip answers within a second. If any of these fail, stop and report.
- [ ] **Step 6: Commit** "Multiplayer: npm run race-night opens the tunnel" (night.js, package.json, test, DESIGN.md).

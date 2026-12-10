# Multiplayer Part 2: Waiting Room and 3-2-1 Start Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Friends who open the invite link land in a waiting room with their name. The host picks a race on the normal setup screen, sees who's in, and presses Start. Everyone gets a 3-2-1 countdown and steps into the start museum on one shared clock.

**Architecture:** Browser only, plus one small `--local` switch for `race-night`. The Part 1 room server is unchanged.
- `src/room-client.js` does the talking: it finds the room, joins, keeps one waiting request open, queues messages in order and works out the server's clock.
- `src/room-view.js` draws the waiting room, the host's room box and the countdown, using plain text only.
- `src/room-night.js` decides what happens when news arrives: redraw, or count down and start the race.
- `main.js` only picks the branch at startup and lets `startRace` take a preset start time.

**Tech Stack:** Vanilla JS ES modules (Vite), node:test + linkedom for DOM tests, Node `http` server from Part 1. No new packages.

**Spec:** docs/superpowers/specs/2026-12-09-multiplayer-design.md. This plan covers its "Built in four parts", item 2, plus the safety requirements that apply to the browser (item 5) and the "Calls made" section.

## Global Constraints

- **The top rule:** "if a feature can't be made safe for the host's PC, the feature is dropped." This part adds no new server routes and no new message types.
- **Player text is only ever shown as plain text** (`textContent`, never HTML), everywhere: names in the waiting room, tracker, notices and results, and other players' article titles. Never use `innerHTML`, `insertAdjacentHTML` or `outerHTML` with room data.
- **No new packages.** Server-side changes stay in `tools/race-server/night.js`.
- **Race logic stays out of** `museum.js`, `geometry.js` and `textures.js`.
- **The 2D screens are dark brown and gold.** Reuse the existing `#setup` and `#daily` styles.
- **Solo play works exactly as today:** `npm run race`, race links on GitHub Pages and the daily race online. With no room, no room code runs beyond one `/room/info` request that fails.
- **Room limits come from Part 1:** at most 8 players (`ROOM_SIZE = 8`, matching `createRoom`'s `maxPlayers`) and names of 1–20 characters. The server cleans names; the client only trims them.
- **Server routes from Part 1, used as they are:**
  - `GET /room/info`: `{room:true}` on the public door; `{room:true, host:true, invite}` on the private door.
  - `GET /room/wait?since=N&token=T` (N is digits only): a snapshot, or `{version, serverNow, nothing:true}` after 25 s.
  - Errors: 403 `{error:'removed'|'unknown'}` and 429.
  - `POST /room/join {name}` returns `{token,id}`, or 409 `{error:'full'}` or 429.
  - `POST /room/leave {token}`.
  - Private door only: `POST /room/host-join {name}` returns `{token,id}`; also `/room/publish {race}`, `/room/start {}` and `/room/remove {id}`.
  - POST bodies are JSON with `Content-Type: application/json`.
- **Snapshot shape (Part 1 `room.snapshot`):**
  - `{version, serverNow, race, startsAt, players:[{id,name,host,inRace,status,article,trips,time}]}`
  - `race` is `{start,goal,trips,routes,level,w}` or null.
  - `status` is one of `'waiting'`, `'racing'`, `'finished'`, `'gave up'` or `'left'`.
- **Copy** is fixed by this plan, in the steps below.
- **Commits** use separate `-m` flags; the last one is exactly `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Work on main; never push.

## Calls made in this plan (Claude's)

- **Names are remembered for the night, not between nights.** The spec says "Names are remembered on each player's computer for next time". But a browser keeps what a page saves separately for each web address, and the tunnel gives a new address every night. So a friend's name is filled in again whenever they reopen the link on the same night. On the next night they type it once more. The host's name is remembered for good, because the host's page is always `localhost:8787`.
- **A friend changes their name** by leaving and joining again (two existing messages) rather than through a new "rename" message. The server stays exactly as Part 1 left it. The friend moves to the end of the list.
- **Each ready pair is offered to the room at once.** Friends see it change as the host picks. Start always uses the last pair offered, and messages go out in order, so Start can't overtake its pair.
- **The server's clock is estimated** from the fastest of the last 10 answers. That is good to within a few tenths of a second over a tunnel; the 3-2-1 is in whole seconds.
- **The start museum loads during the countdown**, so everyone steps in as close to "go" as their connection allows. The clock runs from the end of the countdown, as the spec says.
- **`npm run race-local`** opens the friends' door at `http://127.0.0.1:8788`, reachable on this PC only, with no tunnel. It is for testing the waiting room with a second browser.
- **Left for later parts:** the "still racing" count on the Start button and going back to the waiting room for the next race (Part 4); the tracker and notices (Part 3); rejoining the room after a refresh mid-race (Part 4).

## Review Focus

1. **A name with HTML in it.** A friend named `<img src=x onerror=alert(1)>` shows as those literal characters in the host's list and in every friend's list, and no element is created. Test: Task 3.
2. **A start that arrives late.** A friend's waiting request answers after `startsAt` has already passed (a slow network). No countdown shows; the race starts at once, with its clock running from `startsAt`. Test: Task 5.
3. **Reopening the page after a race has already started.** A friend reloads or rejoins while a race the page has never seen is under way. The page doesn't count down into that old race; the waiting room says "A race is on. You'll join the next one." Test: Task 5.
4. **The host's server restarted while a friend's tab stayed open.** The stored token is now unknown. The friend gets the join form back, with their name filled in and the note "The race night restarted. Join again.", not an error loop. Test: Task 2.
5. **The tunnel goes away.** The tunnel answers with an HTML error (530) or the network fails. After 3 failures in a row the page shows "Lost the connection to the host. Trying again…". It retries every 2 s, never in a tight loop, and hides the message once an answer comes back. Test: Task 2.

---

### Task 1: `race-night --local` (a friends' door for testing on this PC)

Lets the host, and our own checks, try the waiting room with a second browser at `http://127.0.0.1:8788` without opening a tunnel to the internet.

**Files:**
- Modify: `tools/race-server/night.js`
- Modify: `package.json` (add a script)
- Test: `test/night.test.js`

**Interfaces:**
- Produces: `wantsTunnel(argv: string[]) -> boolean`, exported from night.js. It returns false when `argv` includes `--local`.
- Produces: `npm run race-local`, which runs `vite build && node --max-old-space-size=8000 tools/race-server/night.js --local`.

- [ ] **Step 1: Write the failing test** in `test/night.test.js`:

```js
test('--local skips the tunnel; anything else opens it', () => {
  assert.equal(wantsTunnel(['node', 'night.js']), true);
  assert.equal(wantsTunnel(['node', 'night.js', '--local']), false);
  assert.equal(wantsTunnel(['node', 'night.js', '--locale']), true);
});
```

- [ ] **Step 2: Run** `node --test test/night.test.js`. Expected: FAIL (`wantsTunnel` is not exported).

- [ ] **Step 3: Implement** `wantsTunnel(argv)`.
  - In `main()`, when `!wantsTunnel(process.argv)`:
    - skip the cloudflared config check, `findCloudflared` and `openTunnel`;
    - once both doors listen, set `room.invite = \`http://127.0.0.1:${PUBLIC_PORT}\``;
    - print exactly:
      - `Friends' door on this PC only (no tunnel): http://127.0.0.1:8788`
      - `Press Ctrl+C to stop.`
  - Both doors still bind `127.0.0.1` only. Add the `race-local` script to package.json.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Multiplayer: race-night --local for testing on this PC".

---

### Task 2: The room client (`src/room-client.js`)

**Files:**
- Create: `src/room-client.js`
- Test: `test/room-client.test.js`

**Interfaces:**
- Consumes: `hideRoute`, `readRaceLink` from `src/race.js`.
- Produces:
  - `ROOM_SIZE = 8`
  - `findRoom(fetchFn, wait = 3000) -> Promise<{room:true, host:boolean, invite:string|null} | null>`
    - GET `./room/info` with `cache: 'no-store'`.
    - Returns null on a timeout, a non-JSON answer, a status other than 200, or `room !== true`.
  - `roomRace(race) -> {start, goal, trips, routes, level, w}`
    - `level` is `race.level ?? null`.
    - `w` is `race.w ?? hideRoute(race.route ?? [])`.
    - `trips` and `routes` are passed through.
  - `raceFromRoom(r) -> {start, goal, trips, routes, level, route}`: the same race a race link carries, via `readRaceLink`.
  - `serverOffset(samples: number[]) -> number`: the largest sample, or 0 when there are none. A sample is `serverNow - localReceiveTime`; network delay only makes it smaller, so the largest is closest to the truth.
  - `createRoomClient({ fetch, storage, host = false, now = Date.now, sleep = (ms) => new Promise(r => setTimeout(r, ms)), retryMs = 2000, lostAfter = 3 })` returns:
    - `savedName() -> string`: the remembered name, or `''`. Stored under `localStorage` key `wm-room-name`.
    - `me() -> {token, id} | null`. A friend's identity is stored under the key `wm-room` as JSON `{token, id}`. The host's is kept in memory only, because host-join returns the same token for the whole night.
    - `join(name) -> Promise<{ok:true} | {error:'full'|'busy'|'bad name'|'lost'}>`
      - POSTs `./room/host-join` for the host or `./room/join` for a friend.
      - Then saves the name and identity, and starts the wait loop if it isn't running.
      - Maps 409 to `'full'`, 429 to `'busy'`, 400 to `'bad name'`, and a network or non-JSON answer to `'lost'`.
    - `connect() -> boolean`: a friend with a stored identity starts the wait loop and gets true. Without one it returns false.
    - `send(type, body) -> Promise<{status, body}>`
      - POSTs `./room/${type}` as JSON.
      - Calls run strictly one after another, in the order made, so a publish always lands before the Start that follows it.
      - A network failure resolves `{status: 0, body: null}`.
    - `offset() -> number`: `serverOffset` over the last 10 samples.
    - `onSnapshot(fn)` and `onStatus(fn)`. The status is one of `'ok'`, `'lost'`, `'removed'` or `'unknown'`.
    - `stop()`: ends the loop after the current request.
- **Wait loop (the algorithm the tests pin):**
  - Start with `since = 0`. Each turn, GET `./room/wait?since=${since}&token=${token}`.
  - **No answer, a non-JSON answer, or a status of 500 or more:**
    - count a failure;
    - when failures reach `lostAfter`, emit `'lost'` once;
    - `await sleep(retryMs)`.
  - **Any JSON answer:**
    - reset the failures, emitting `'ok'` if `'lost'` had been emitted;
    - then handle the status as below.
  - **403:**
    - emit `'removed'` if `body.error === 'removed'`, otherwise `'unknown'`;
    - on `'unknown'`, also remove `wm-room`;
    - stop the loop.
  - **429 or 400:** `await sleep(retryMs)` and continue.
  - **200:**
    - push `body.serverNow - now()` as a sample;
    - unless `body.nothing`, set `since = body.version` and emit the snapshot.

- [ ] **Step 1: Write the failing tests** in `test/room-client.test.js`.
  - Use a fake `fetch` that answers from a queue of `{status, json}` items, or throws to stand for a network failure. Use a fake `sleep` that records its waits, a Map-backed `storage`, and an injected `now`.
  - Tests:
    - `findRoom: the friends' door, the host's door, and no room`:
      - `{room:true}` gives `{room:true, host:false, invite:null}`;
      - `{room:true, host:true, invite:'https://x.trycloudflare.com'}` passes through;
      - a 404 with an HTML body gives null;
      - a thrown error gives null.
    - `roomRace and raceFromRoom carry a race there and back`:
      - `roomRace({start:'Tea', goal:'Coffee', trips:2, routes:5, level:'easy', route:['Tea','Milk','Coffee']})` gives `w === hideRoute(['Tea','Milk','Coffee'])`;
      - `raceFromRoom` of that result `.route` deep-equals `['Tea','Milk','Coffee']`;
      - a daily entry that already has `w` keeps it unchanged.
    - `serverOffset takes the largest sample`: `[ -40, 10, 3 ]` gives 10, and `[]` gives 0.
    - `a friend joins, the token is kept, and the first snapshot arrives`:
      - after `join('Sam')`, storage `wm-room` holds `{token, id}` and `wm-room-name` is `'Sam'`;
      - the first wait URL contains `since=0&token=<token>`;
      - `onSnapshot` gets the body;
      - the next URL has `since=<body.version>`.
    - `"nothing" keeps the version it had`: after a nothing answer the next URL repeats the same `since`.
    - `join answers: full, busy, bad name`: 409 gives `{error:'full'}`, 429 gives `{error:'busy'}`, and 400 gives `{error:'bad name'}`. No token is stored.
    - `the host joins through host-join and keeps no token on disk`: the POST URL ends in `room/host-join`, and storage has no `wm-room`.
    - `removed: the loop stops and says so`: a 403 `{error:'removed'}` emits `'removed'` and no further fetch is made.
    - **Review Focus 4** — `a restarted server forgets the token: back to joining`:
      - a 403 `{error:'unknown'}` emits `'unknown'`;
      - `wm-room` is gone;
      - `savedName()` is still `'Sam'`;
      - `connect()` now returns false.
    - **Review Focus 5** — `the tunnel goes away: lost after 3 failures, retried every 2 s, found again`:
      - answers: 530 HTML, a throw, 530 HTML, then 200 snapshot;
      - `'lost'` is emitted exactly once, after the third failure;
      - `sleep` was called with 2000 each time;
      - `'ok'` is emitted before the snapshot.
    - `messages go out one at a time, in order`:
      - `send('publish', …)` and `send('start', {})` are called back to back, with the first fetch held open;
      - the second fetch doesn't begin until the first resolves;
      - the bodies are JSON with header `Content-Type: application/json`.

- [ ] **Step 2: Run** `node --test test/room-client.test.js`. Expected: FAIL (the module is missing).

- [ ] **Step 3: Implement `src/room-client.js`** to the interfaces above. Use relative URLs (`./room/...`) so the module works on both doors.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Multiplayer: room client (join, waiting requests, server clock)".

---

### Task 3: The waiting room's look (`src/room-view.js`, `index.html`, `src/style.css`)

**Files:**
- Create: `src/room-view.js`
- Modify: `index.html`. Add these inside `#start-screen`:
  - `#waiting`, after `#setup`, with:
    - `.waiting-title`, with the text `Race night`;
    - `.waiting-pair`;
    - `#join-form`, holding `<input id="name-input" maxlength="20" autocomplete="nickname">` and `<button id="join-btn">Join</button>`;
    - `.waiting-players`;
    - `.waiting-status`;
    - `#waiting-note`.
  - `#room-host`, as the first child of `#setup`, with:
    - `.invite-line`;
    - `<button id="copy-invite">Copy invite link</button>`;
    - `#host-name-input` (maxlength 20);
    - `.room-players`.
  - `#countdown`, directly in `<body>`, holding a big number.
  - All three start with the class `hidden`.
- Modify: `src/style.css`. Style `#waiting` like `#setup`'s panel, and `#room-host` like `#daily` (gold border, dark brown). `#countdown` is a large gold number centred on screen, with `pointer-events:none`.
- Test: `test/room-view.test.js`. Use linkedom over `index.html`, in the same way as `test/setup-friends.test.js`.

**Interfaces:**
- Consumes: `ROOM_SIZE` from room-client.js, and `LEVELS` from race.js for the level names.
- Produces (pure functions):
  - `pairLine(race) -> string`. Gives `'Nintendo → Corazon Aquino · Medium'`, or with no level `'Tea → Coffee'`. A null race gives `''`.
  - `countLine(snapshot) -> string`, for example `'Players (3/8)'`.
  - `playerItems(snapshot, meId) -> [{id, text, host, me}]`, in snapshot order. `text` is `'Ed (host)'` for the host and the bare name otherwise.
  - `statusLine(snapshot, meId) -> string`. `H` is the host player's name, or `'the host'` when no player is the host.
    - When `race` is null: `Waiting for ${H} to pick a race…`
    - When any player has `inRace && status === 'racing'` and the player whose id is `meId` doesn't: `A race is on. You'll join the next one.`
    - Otherwise: `Waiting for ${H} to start…`
- Produces (DOM; every piece of player text goes in through `textContent` or `.value`):
  - `showJoin({ name, note = '', onJoin })`
    - Shows `#waiting` with `#join-form`. Hides `.waiting-players` and `.waiting-status`.
    - Fills `#name-input` with `name` and puts `note` in `#waiting-note`.
    - The Join button and Enter in the input call `onJoin(trimmed)`, but only when the trimmed name isn't empty.
  - `showWaiting(snapshot, meId)`
    - Shows `#waiting`, hides `#join-form`, and fills the pair, the count, the player list and the status.
    - The list is one `<span>` per player inside `.waiting-players`. Players are separated by `' · '` text nodes, and the player's own name gets class `me`.
  - `showHostRoom(snapshot, meId, { invite, onRemove, onRename })`
    - Fills `#room-host`.
    - `.invite-line` shows `invite`, or `Opening the invite link…` while invite is null; `#copy-invite` is disabled until there is one.
    - `.room-players` shows the count, then one row per player with a `Remove` button next to each player except the host. The button calls `onRemove(id)`.
    - A `change` on `#host-name-input` calls `onRename(trimmed)` when it isn't empty.
  - `showCountdown(n: number|null)`: shows `#countdown` with `String(n)`, or hides it when `n` is null.
  - `showRoomMessage(text|null)`: puts `text` in `#waiting-note` and shows `#waiting`. Null clears the note.
  - `hideRoom()`: hides `#waiting` and `#countdown`.
- **Fixed copy** (used by Task 5):
  - `ROOM_TEXT.removed = 'You were removed from this race night.'`
  - `ROOM_TEXT.lost = 'Lost the connection to the host. Trying again…'`
  - `ROOM_TEXT.full = 'The room is full (8 players).'`
  - `ROOM_TEXT.busy = 'Lots of people are joining at once. Try again in a moment.'`
  - `ROOM_TEXT.restarted = 'The race night restarted. Join again.'`
  - `ROOM_TEXT.badName = 'Pick a name of 1 to 20 letters.'`

- [ ] **Step 1: Write the failing tests** in `test/room-view.test.js`.
  - Pure functions:
    - `pairLine` gives `'Nintendo → Corazon Aquino · Medium'` and `'Tea → Coffee'`.
    - `countLine` of 3 players gives `'Players (3/8)'`.
    - `playerItems` marks the host and `me`.
  - `statusLine`, three cases:
    - no race gives `'Waiting for Ed to pick a race…'`;
    - a race with nobody racing gives `'Waiting for Ed to start…'`;
    - someone racing while `me` is waiting gives `"A race is on. You'll join the next one."`;
    - with no host in the snapshot, the text says `'the host'`.
  - **Review Focus 1** — `a name with HTML in it is shown as text, everywhere`. Take a snapshot with a player named `<img src=x onerror=alert(1)>`. After `showWaiting` and `showHostRoom`:
    - `document.querySelectorAll('#waiting img, #room-host img').length === 0`;
    - `.waiting-players` `textContent` includes the literal `<img src=x onerror=alert(1)>`;
    - the same holds for `.room-players`.
  - `the host's list has Remove beside every friend, not the host`: with 3 players (1 host), there are exactly 2 Remove buttons, and clicking the first calls `onRemove` with that friend's id.
  - `the invite waits, then can be copied`:
    - with `invite: null`, `.invite-line` says `Opening the invite link…` and `#copy-invite` is disabled;
    - with an invite, the line shows it and the button is enabled.
  - `join needs a name`:
    - clicking Join with `'   '` doesn't call `onJoin`;
    - with `'  Sam '`, it calls `onJoin('Sam')`.
  - `the countdown shows the number and hides at null`.

- [ ] **Step 2: Run** `node --test test/room-view.test.js`. Expected: FAIL (the module is missing).

- [ ] **Step 3: Implement** `src/room-view.js`, plus the `index.html` and `style.css` changes. Use `document.createElement` and `textContent` only.

- [ ] **Step 4: Run** `npm test`. Expected: all pass. Also run `npx vite build`. Expected: it builds.

- [ ] **Step 5: Commit** with the message "Multiplayer: waiting room and host room box (plain text only)".

---

### Task 4: The host's setup in a race night (`src/setup.js`)

**Files:**
- Modify: `src/setup.js`
- Test: `test/setup.test.js`. Follow its existing pattern, with a fake `fetch` for `./api/*` answers.

**Interfaces:**
- Produces: `showSetup({ race, info, daily = null, onStart, room = null })`. `room` is `{ onPick(race) }` or null.
  - With `room`:
    - `#start-race` reads `Start race for everyone`;
    - `#play-daily` reads `Use today's race`;
    - clicking `#play-daily` fills the start and goal inputs with the daily pair and makes it the current race (no `onStart`);
    - every time a race becomes ready to start (the same test that enables `#start-race`), `room.onPick(race)` is called with it.
  - Without `room`, everything is exactly as today.

- [ ] **Step 1: Write the failing tests** in `test/setup.test.js`:
  - `in a race night the daily button fills the pair in instead of starting`:
    - `showSetup({ race:null, info:{dumpDate:null}, daily, onStart, room:{onPick} })`;
    - click `#play-daily`;
    - `onStart` isn't called;
    - the inputs hold the daily pair;
    - `onPick` was called with `daily`;
    - `#start-race` is enabled and reads `Start race for everyone`.
  - `in a race night a rated pair is offered to the room`: after a pair is typed and rated (use the file's existing rating test setup), `onPick` gets the rated race.
  - `solo setup is unchanged`: without `room`, `#play-daily` reads `Play today's race` and clicking it calls `onStart(daily)`.

- [ ] **Step 2: Run** `node --test test/setup.test.js`. Expected: the two room tests FAIL.

- [ ] **Step 3: Implement** the `room` option. Call `onPick` from `ready()` when its `ok` is true.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Multiplayer: host's setup offers each ready pair to the room".

---

### Task 5: Race night in the game (`src/room-night.js`, `src/main.js`)

**Files:**
- Create: `src/room-night.js`
- Modify: `src/main.js`
- Modify: `docs/DESIGN.md`. Add a "Multiplayer Part 2" entry, with how to test using `npm run race-local` and a second browser or a private window at `http://127.0.0.1:8788`.
- Test: `test/room-night.test.js`

**Interfaces:**
- Consumes:
  - `createRoomClient`, `findRoom`, `roomRace`, `raceFromRoom` (Task 2);
  - the `room-view.js` functions and `ROOM_TEXT` (Task 3);
  - the `showSetup` `room` option (Task 4).
- Produces: `createRoomNight({ client, view, hostRoom = null, now = Date.now, later = (fn, ms) => setTimeout(fn, ms), cancel = clearTimeout, onCountdown, onRace })` returning `{ handle(snapshot), redraw() }`.
  - `hostRoom` is `{ invite, onRemove, onRename }` on the host's page and null on a friend's. main.js updates `hostRoom.invite` when the link arrives, then calls `redraw()`, which redraws the last snapshot.
  - `view` is an object with `showWaiting`, `showHostRoom`, `showCountdown` and `hideRoom`; tests pass a fake that records calls.
  - **First snapshot:** remember its `startsAt` as already seen. This snapshot never starts a countdown.
  - **Every snapshot:** while not racing locally, redraw: `view.showHostRoom(snapshot, me.id, hostRoom)` when there is a `hostRoom`, or `view.showWaiting(snapshot, me.id)` for a friend.
  - **A new start:** `startsAt` isn't null, differs from the one seen, and the player `me.id` has `inRace: true`, while not racing locally. Then:
    - remember `startsAt` and cancel any countdown already running;
    - call `onCountdown(race)`, where `race = raceFromRoom(snapshot.race)`;
    - tick: `left = startsAt - (now() + client.offset())`;
    - while `left > 0`, call `view.showCountdown(Math.ceil(left / 1000))` and schedule the next tick with `later(tick, left % 1000 || 1000)`;
    - when `left <= 0`:
      - `view.showCountdown(null)` and `view.hideRoom()`;
      - mark yourself as racing locally;
      - `onRace(race, startsAt - client.offset())`, where the second argument is the local time the race clock started.
  - **While racing locally,** snapshots are ignored. The next race, the tracker and results come in Parts 3–4.
- main.js changes:
  - `startRace(race, startedAt = null)`: after `newRun`, set `run.startedAt = startedAt` when it isn't null. `beginTimer` already keeps an existing start.
  - **Startup** (the setup branch at the bottom of main.js): add `findRoom((...a) => fetch(...a))` to the `Promise.all`.
    - **`room` exists without `host`** (a friend):
      - `history.replaceState(null, '', location.pathname)`;
      - do **not** show the setup;
      - make the client, and call `connect()`, or `showJoin({name: client.savedName(), onJoin})` when that returns false;
      - wire `onStatus` as follows:
        - `'lost'` calls `showRoomMessage(ROOM_TEXT.lost)`;
        - `'ok'` calls `showRoomMessage(null)`;
        - `'removed'` calls `showRoomMessage(ROOM_TEXT.removed)` with the join form hidden;
        - `'unknown'` calls `showJoin({name, note: ROOM_TEXT.restarted, onJoin})`;
      - a `join` error shows `ROOM_TEXT.full`, `busy`, `badName` or `lost` as the join form's note.
    - **`room.host`:**
      - call `showSetup` with `room: { onPick: (r) => client.send('publish', { race: roomRace(r) }) }` and `onStart: () => client.send('start', {})`;
      - make the host client and call `join(savedName() || 'Host')`;
      - `onRemove(id)` calls `client.send('remove', {id})`;
      - `onRename(name)` calls `client.join(name)`;
      - while `invite` is null, call `findRoom` again every 3 s and redraw when it arrives;
      - `#copy-invite` copies the invite with `navigator.clipboard.writeText`, and the button reads `Copied!` for 1.5 s.
    - **No room:** exactly as today.
  - `onCountdown(race)` calls `getArticle(race.start).catch(() => {})`, so the start museum is loading during the countdown. `onRace(race, startedAt)` calls `startRace(race, startedAt)`.
  - **A friend reloading during a race** keeps today's restore path (race link plus saved run), because that branch runs before the room check. Rejoining the room mid-race is Part 4.

- [ ] **Step 1: Write the failing tests** in `test/room-night.test.js`.
  - Use a fake client (`offset()` returns a set value; `me()` returns `{id: 2}`), a recording view, a controllable `now`, and a `later` that stores the callback for the test to run.
  - Tests:
    - `the first snapshot only draws the room`: a snapshot with an old `startsAt` (and `me` `inRace`) means no `onCountdown` call, and `showWaiting` called once.
    - `the host's page draws the host room box, and again when the invite arrives`:
      - with a `hostRoom`, `showHostRoom` is called instead of `showWaiting`, with that `hostRoom`;
      - after `hostRoom.invite` is set and `redraw()` is called, it is called again with the same snapshot.
    - `Start counts down 3, 2, 1, then the race begins on the server's clock`:
      - offset 500, `now` 10_000; a second snapshot has `startsAt = 13_500` and `me` `inRace`;
      - `onCountdown` is called once with the race (`.start` and `.goal` match);
      - the countdown shows 3; set `now` to 11_100, run `later`, and it shows 2; at 12_100 it shows 1;
      - at 13_000, `showCountdown(null)` is called and `onRace` gets `(race, 13_000)`, which is `startsAt - offset`.
    - **Review Focus 2** — `a start that arrives late begins at once with the clock from startsAt`:
      - offset 0; `now` 20_000; a snapshot with `startsAt = 18_000`;
      - no number is ever shown;
      - `onRace` is called right away with startedAt 18_000.
    - **Review Focus 3** — `a race already on when you join isn't counted into`:
      - the first snapshot has `startsAt` and another player racing, and `me` not `inRace`;
      - a later snapshot (a new version, same `startsAt`) still doesn't call `onCountdown`.
    - `someone who joined after Start waits for the next one`: a new `startsAt` where `me.inRace` is false means no countdown.
    - `Start pressed twice: the countdown restarts, and only one race begins`:
      - a second new `startsAt` arrives mid-countdown;
      - the first timer is cancelled (`cancel` was called with it);
      - `onRace` is called exactly once, with the later `startsAt - offset`.
    - `while racing, news doesn't redraw the room`: after `onRace`, a further snapshot calls neither `showWaiting` nor `onCountdown`.

- [ ] **Step 2: Run** `node --test test/room-night.test.js`. Expected: FAIL (the module is missing).

- [ ] **Step 3: Implement** `src/room-night.js` and the main.js wiring above.

- [ ] **Step 4: Run** `npm test`. Expected: all pass. Then run `npx vite build`. Expected: it builds.

- [ ] **Step 5: Playtest on this PC**, with no tunnel.
  - Start `npm run race-local` in the background.
  - **Host tab:** `http://localhost:8787`. It shows the room box, `http://127.0.0.1:8788` as the invite, and the host listed as `Host (host)`.
  - **Friend tab:** a separate browser context at `http://127.0.0.1:8788`. It shows the join form. Join as `Sam`:
    - the host's list shows `Sam` with Remove;
    - the friend's waiting room shows `Players (2/8)` and `Waiting for Host to pick a race…`.
  - **Host picks a race:** click Random pair, or use today's race. The friend's pair line updates without a reload.
  - **Host presses Start race for everyone:** both tabs count down 3-2-1 and load the start museum. Both race clocks read within 1 s of each other.
  - **Remove:** have a third context join and the host remove it. The third context shows `You were removed from this race night.`
  - **Stop the server:** within about 10 s the friend's tab shows `Lost the connection to the host. Trying again…`.
  - Stop only the process this step started.

- [ ] **Step 6: Commit** with the message "Multiplayer: waiting room and 3-2-1 start in the game", including the DESIGN.md entry.

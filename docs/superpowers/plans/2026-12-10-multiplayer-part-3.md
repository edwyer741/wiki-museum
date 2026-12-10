# Multiplayer Part 3: Players Tracker and Notices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** During a race night, every player's HUD top-right corner lists the other players, each with the article they're in and their trips. A notice appears when someone finishes or gives up.

**Architecture:**
- Each player's game reports its own progress to the room using Part 1's existing messages (`enter`, `finish` and `giveup`). The room client retries refused messages and spaces out its waiting requests, so a busy race stays inside the server's limits.
- `room-night.js` passes snapshots that arrive during the race to a new tracker module, `src/race-tracker.js`. That module draws the corner list and the notices, as plain text only.
- The server gets three small fixes: waits get their own limit, so they no longer eat into the 5 messages a second; a give-up records its article and time correctly; and the cloudflared settings check covers every folder cloudflared reads.

**Tech Stack:** Vanilla JS ES modules (Vite), node:test + linkedom, Node `http` server from Part 1. No new packages.

**Spec:** docs/superpowers/specs/2026-12-09-multiplayer-design.md. This plan covers "During the race" (step 5) and "Built in four parts", item 3, plus the safety requirements it touches (items 3, 4 and 5).

## Global Constraints

- **The top rule:** "if a feature can't be made safe for the host's PC, the feature is dropped." No new routes and no new message types. Every server limit stays at least as strict as today.
- **Player text is only ever shown as plain text** (`textContent`, never HTML), everywhere: names in the waiting room, tracker, notices and results; article titles from other players too.
- **Limits (spec, safety item 4):** "at most 5 messages a second per player and one waiting request per player … anything over gets turned away (429)."
- **Message checks (Part 1, unchanged):**
  - `enter {token, title, trips}`;
  - `finish {token, trips}`;
  - `giveup {token, at, trips}`;
  - titles 1–255 characters with no control or format characters;
  - trips are whole numbers from 0 to 10,000.
- **The HUD's top-right corner is the tracker's** (spec: "kept free for this"). The left-hand HUD and the crosshair stay as they are.
- **No new packages.** Race logic stays out of `museum.js`, `geometry.js` and `textures.js`.
- **The 2D screens are dark brown and gold.** The tracker matches the HUD box (`#hud`: dark translucent fill, gold left border, `pointer-events: none`).
- **Solo play works exactly as today.** With no room race, nothing is reported and no tracker shows.
- **Commits** use separate `-m` flags; the last one is exactly `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Work on main; never push.

## Calls made in this plan (Claude's)

- **Waits get their own limit of 3 a second per player,** separate from the spec's 5 messages a second. Part 2 counted waits against the same 5 to stop two tabs from looping, and a busy race would then refuse progress reports. A player can now make at most 8 requests a second instead of 5; the extra 3 are cheap waiting requests, at most one held open per player. (Ruling, after the Task 1 review.)
- **The game waits at least 400 ms between its waiting requests,** so a burst of room changes is picked up as one update and stays under 3 a second.
- **A refused report (429) is tried again**: after 1 s, up to 5 times, in order. An `enter` can never overtake a `finish`.
- **The tracker shows only the other players in this race,** in join order. Late joiners and the player themselves aren't listed; your own progress is already in the HUD. Before a player's first report, they show at the start article with 0 trips.
- **Notices last 6 s,** and at most 3 show at once, newest at the bottom. There are none for yourself and none for what happened before you started watching.
- **A give-up's time** is counted on the server from the shared start, like a finish's.
- **Left for Part 4:**
  - the shared results screen;
  - a "left" notice;
  - reconnecting after a refresh mid-race. Today a refreshed page carries on solo, with no tracker.

## Review Focus

1. **A busy race of 8 players**, with doors every few seconds. Nobody's progress is lost: refused reports are retried in order, and waits stay under the server's limit. Tests: Task 2 (retry, spacing) and Task 1 (separate budgets).
2. **An article title that is valid on Wikipedia but looks like HTML** (for example `<b>`, or `Romeo & Juliet`). It shows as those exact characters in the tracker and the notices, and no element is created. Test: Task 3.
3. **The same snapshot arriving twice, or a snapshot that skips a version** (several changes at once). Each finish or give-up gets exactly one notice, never repeated, never missed. Test: Task 3.
4. **A long player name or article title in the corner.** It stays inside the corner box and never covers the HUD or the crosshair: it is cut with an ellipsis and the box has a maximum width. The pause screen's route tracker still moves clear of it. Test: Task 3 (the CSS rule, checked through the stylesheet text) and the Task 4 playtest.
5. **You finish while others are still racing.** Your win screen shows as today, and the tracker keeps updating behind it, so it is current when you choose Keep exploring. Test: Task 4.

---

### Task 1: Server: a separate wait budget, give-up time, and every cloudflared settings folder

**Files:**
- Modify: `tools/race-server/public-door.js`, `tools/race-server/room.js` and `tools/race-server/night.js`
- Test: `test/public-door.test.js`, `test/room.test.js` and `test/night.test.js`

**Interfaces:**
- Produces:
  - `createRoomRoutes(room, { …, perSecond = 5, waitsPerSecond = 3 })`. Messages and waits are counted in two separate per-token sliding windows, each refused with 429 when full.
  - The waits window keeps the rule that the token must be known (`room.seen`) before it is counted. `leave` deletes both windows' entries, and so does `remove` (the host's action, when it succeeds).
  - `room.giveUp(token, at, trips, now)` sets `article = at`, `trips`, and `time = now - startsAt`.
  - `cloudflaredConfigFound({ exists, home })` checks `config.yml` and `config.yaml` in `${home}/.cloudflared`, `${home}/.cloudflare-warp` and `${home}/cloudflare-warp`.

- [ ] **Step 1: Write the failing tests.**
  - `waits and messages have separate limits`:
    - with an injected clock, a token's 5 waits in one second are all answered;
    - 5 `enter` messages in the same second are all 200;
    - the 6th wait gets 429, and so does the 6th message;
    - after 1000 ms both are accepted again.
  - `a removed player's counts are dropped`:
    - remove a player through the private door's routes, using `createRoomRoutes` with the private actions, or with the counts visible through a test hook;
    - their token's windows are gone.
    - If the counts aren't observable, assert instead that removal then a fresh join of a new token behaves normally, and say so in the report.
  - `room.test.js`:
    - `a give-up records where and when`: after `start(1000)` (startsAt 4000), `giveUp(token, 'Octopus', 3, 9000)` makes the snapshot player show `{status:'gave up', article:'Octopus', trips:3, time:5000}`.
  - `night.test.js`:
    - `cloudflared settings in any of its folders stop a race night`;
    - `exists` returning true only for `${home}/.cloudflare-warp/config.yaml` gives that path, and likewise for `${home}/cloudflare-warp/config.yml`.

- [ ] **Step 2: Run** `node --test test/public-door.test.js test/room.test.js test/night.test.js`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the three changes. Update the limits comment at the top of `createRoomRoutes`.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Race server: waits get their own limit; give-up time; all cloudflared folders".

---

### Task 2: The room client reports progress safely (`src/room-client.js`)

**Files:**
- Modify: `src/room-client.js`
- Test: `test/room-client.test.js`

**Interfaces:**
- Produces:
  - `client.report(type, body) -> Promise<{status, body}>` for `enter`, `finish` and `giveup`.
    - Adds `token: me().token` and goes through the same in-order queue as `send`.
    - On 429 it waits `reportRetryMs` (default 1000, via the injected `sleep`) and tries again, up to `reportTries` attempts in all (default 5). The queue holds while it waits, so later reports stay behind it.
    - Any other answer, or a network failure, ends it with that answer; it is not retried.
    - With no identity it resolves `{status: 0, body: null}` without a request.
  - The wait loop spaces its requests: after a 200 answer with a snapshot, the next wait starts no sooner than `minGapMs` (default 400) after the previous wait started, using `sleep` for the difference.
  - New `createRoomClient` options: `reportRetryMs = 1000`, `reportTries = 5`, `minGapMs = 400`.

- [ ] **Step 1: Write the failing tests:**
  - `report adds the token and goes in order`: `report('enter', {title:'Tea', trips:1})` then `report('finish', {trips:1})` give POST bodies `{title:'Tea', trips:1, token}` then `{trips:1, token}`, in that order.
  - `a refused report is tried again after 1 s, in order`:
    - the first `enter` answers 429, then 200;
    - a `finish` queued behind it is sent only after the retried `enter` succeeds;
    - `sleep` was called with 1000.
  - `a report gives up after 5 tries`: five 429s give `{status:429}`, and there are exactly 5 fetches.
  - `no identity, no report`: no fetch, and `{status:0, body:null}`.
  - `waits are spaced at least 400 ms apart`:
    - with `now` controlled, two snapshot answers 30 ms apart make the client `sleep(370)` before the second wait;
    - a hold that already lasted longer than 400 ms adds no sleep.

- [ ] **Step 2: Run** `node --test test/room-client.test.js`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the changes.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Room client: progress reports retry in order; waits spaced 400 ms".

---

### Task 3: The tracker and notices (`src/race-tracker.js`, `index.html`, `src/style.css`)

**Files:**
- Create: `src/race-tracker.js`
- Modify: `index.html`. Add these directly in `<body>`, after `#hud`, each starting `hidden`:
  - `<div id="players"></div>`;
  - `<div id="notices"></div>`.
- Modify: `src/style.css`:
  - `#players`: fixed at `top:16px; right:16px`. `max-width: min(420px, 40vw)`. It has the `#hud` box look, with the gold border on the right instead of the left, and `pointer-events:none`.
  - Each `.player-row` shows `.player-name` (24px, bold, `#fff4d8`) and `.player-detail` (20px, `#f0d080`) on one line each. Both use `white-space:nowrap; overflow:hidden; text-overflow:ellipsis`.
  - `#notices`: fixed at the right, just under `#players`; placement is the implementer's choice. Same width cap, `pointer-events:none`. Each `.notice` is 22px gold text on the dark box.
- Test: `test/race-tracker.test.js` (linkedom over `index.html`)

**Interfaces:**
- Consumes: `formatTime` from `src/race.js` and `tripsText` from `src/screens.js`.
- Produces (pure functions):
  - `trackerRows(snapshot, meId) -> [{id, name, detail}]`. Only players with `inRace`, other than `meId`, in snapshot order. `detail`, by status:
    - `racing`: `${p.article ?? snapshot.race.start} · ${tripsText(p.trips)}`
    - `finished`: `Finished · ${formatTime(p.time)} · ${tripsText(p.trips)}`
    - `gave up`: `Gave up · ${tripsText(p.trips)}`
    - `left`: `Left`
  - `newNotices(prev, next, meId) -> string[]`. For each player in `next` (not `meId`, `inRace`) whose status is `finished` or `gave up` now, and wasn't in `prev`:
    - `finished`: `${name} finished in ${formatTime(time)}!`
    - `gave up`: `${name} gave up.`
    - When `prev` is null, the answer is `[]`.
    - Players are matched by `id`, so a skipped version still produces each change exactly once.
- Produces (DOM; plain text only):
  - `showTracker(rows)`: fills `#players` with one `.player-row` per row and shows it. An empty list hides it.
  - `hideTracker()`: hides `#players` and `#notices`.
  - `showNotice(text, { later = (fn, ms) => setTimeout(fn, ms) } = {})`:
    - appends a `.notice` to `#notices` and shows it;
    - removes it after 6000 ms;
    - when more than 3 are showing, removes the oldest.

- [ ] **Step 1: Write the failing tests:**
  - `rows: others in the race only, with where they are`:
    - a snapshot with me (id 1), Sam racing in `Octopus` with 3 trips, Kim finished at 252000 ms with 4 trips, Max gave up with 2 trips, Lee left, and Ann not `inRace`;
    - the rows for Sam, Kim, Max and Lee are, in that order:
      - `Octopus · 3 trips`
      - `Finished · 4:12 · 4 trips`
      - `Gave up · 2 trips`
      - `Left`
    - Sam with `article: null` and 0 trips shows `${race.start} · 0 trips`.
  - `notices: each finish or give-up once`:
    - Kim going from racing to finished gives `['Kim finished in 4:12!']`;
    - the same snapshot passed again as `prev` and `next` gives `[]`;
    - with `prev = null` the answer is `[]`;
    - my own finish gives no notice;
    - a jump where two players change at once gives two notices.
  - **Review Focus 2** — `titles and names that look like HTML stay text`:
    - Sam in article `<b>Bold</b>`, named `<img src=x onerror=alert(1)>`;
    - after `showTracker`, `#players` has no `b` or `img` element, and its `textContent` includes both strings literally;
    - after `showNotice('<img src=x> finished in 1:00!')`, there is no `img` in `#notices`.
  - `notices fade after 6 s and at most 3 show`: with a recording `later`, 4 notices leave 3 `.notice` elements; running the first stored callback removes that notice.
  - **Review Focus 4** — `long names are cut, not spread`: the stylesheet text for `.player-name` and `.player-detail` includes `text-overflow: ellipsis`, and `#players` has a `max-width`. Read `src/style.css` as text.
  - `an empty list hides the corner`.

- [ ] **Step 2: Run** `node --test test/race-tracker.test.js`. Expected: FAIL (the module is missing).

- [ ] **Step 3: Implement** `src/race-tracker.js`, plus the `index.html` and `style.css` changes.

- [ ] **Step 4: Run** `npm test`. Expected: all pass. Then run `npx vite build`. Expected: it builds.

- [ ] **Step 5: Commit** with the message "Multiplayer: players tracker and notices (plain text only)".

---

### Task 4: Reporting and the tracker in the game (`src/room-night.js`, `src/main.js`)

**Files:**
- Modify: `src/room-night.js`, `src/main.js` and `docs/DESIGN.md` (a "Multiplayer Part 3" entry)
- Test: `test/room-night.test.js`

**Interfaces:**
- Consumes: `client.report` (Task 2); `trackerRows`, `newNotices`, `showTracker`, `hideTracker` and `showNotice` (Task 3).
- Produces:
  - `createRoomNight({ …, onRaceSnapshot = () => {} })`. While racing locally, `handle(snapshot)` no longer drops snapshots: it calls `onRaceSnapshot(snapshot, prev)`, where `prev` is the previous snapshot this night saw during the race, or null for the first one. The waiting room is still not drawn while racing.
  - The snapshot that started the race (the one carrying the new `startsAt`) counts as the first `prev`, so a finish arriving right after the start is noticed.
- main.js:
  - **The room race.**
    - A module-level `roomRace = null`. `nightHooks.onRace` sets it to `{ client, meId }` before calling `startRace`.
    - `reportRoom(type, body)` does nothing unless `roomRace` is set; otherwise it calls `roomRace.client.report(type, body)` and ignores the result.
    - Wire `onRace` per page, so it knows its client: `friendNight` and `hostNight` pass their own hooks.
  - **Reports**, only while `run` is the room race and not finished:
    - after the start museum loads in `start()`: `enter {title: article.title, trips: 0}`;
    - in `travel` after `recordTrip`: `enter {title: article.title, trips: run.trips.length}`;
    - in the `isGoal` branch, before `finishRace()`: `finish {trips: run.trips.length}`;
    - in Give up's `onLeave`, right after `giveUp(run, here, …)`: `giveup {at: here, trips: run.trips.length}`.
    - Nothing is reported on a refresh restore, or in solo play.
  - **Tracker:** `onRaceSnapshot(snapshot, prev)` does two things:
    - draws `showTracker(trackerRows(snapshot, meId))`;
    - calls `showNotice` for each of `newNotices(prev, snapshot, meId)`.
    - Notices play no sound. This part adds no sounds; the sound stays calm.
  - The tracker shows with the HUD: when the HUD is hidden, `#players` is hidden too (in `updateHud`), and shown again when there are rows.
  - `placeTracker()` treats `#players` like `#hud`: if the route tracker would overlap it, the route tracker moves below the lower of the two boxes.
  - **Review Focus 5:** finishing doesn't stop the snapshots or the tracker.

- [ ] **Step 1: Write the failing tests** in `test/room-night.test.js`:
  - `while racing, snapshots go to the race, with the one before`:
    - after a countdown into a race, two further snapshots call `onRaceSnapshot` twice;
    - the first call's `prev` is the starting snapshot, and the second's `prev` is the first;
    - `showWaiting` is not called.
  - `a finish right after the start is noticed`: the snapshot after the starting one, with Kim finished, is delivered with `prev` set to the starting snapshot. Feeding both through `newNotices` gives Kim's notice.
  - **Review Focus 5** — `after you finish, snapshots keep coming`: the night has no "finished" state, so handle keeps delivering. Assert that 3 snapshots after `onRace` all reach `onRaceSnapshot`.

- [ ] **Step 2: Run** `node --test test/room-night.test.js`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the `room-night.js` change and the main.js wiring above.

- [ ] **Step 4: Run** `npm test`. Expected: all pass. Then run `npx vite build`. Expected: it builds.

- [ ] **Step 5: Playtest on this PC** with `npm run race-local`: the host at `localhost:8787` and a friend at `127.0.0.1:8788`, in a separate context.
  - Start a race.
  - **Tracker:** the host's corner shows `Sam` and `<start> · 0 trips`. When Sam goes through a door, the host's corner changes to the new article with `1 trip` within a second, and the same works the other way.
  - **Give up:** Sam gives up. The host gets the notice `Sam gave up.` and the row reads `Gave up · N trips`.
  - **Finish:** start a new race with a pair one door apart. Sam reaches the goal, and the host gets `Sam finished in m:ss!`.
  - **Solo:** a solo race (`npm run race`, or no room) shows no corner box.
  - Stop only the process this step started.

- [ ] **Step 6: Commit** with the message "Multiplayer: progress reports, tracker and notices in the game", including the DESIGN.md entry.

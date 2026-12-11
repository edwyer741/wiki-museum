# Bonus Goals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a race night race, Keep exploring hands out bonus goals two doors away, the count shows on everyone's results and corner, the live results sit on the pause screen while exploring, and explorers hear "Everyone's finished" when the last racer is done.

**Architecture:** The host's server gains one checked message, `bonus` (a whole number), stored per player and carried in the snapshot. In the browser, a pure module picks goals from Wikipedia articles through the game's own article loader, and the results/tracker modules learn the bonus suffix and a second results box. main.js only wires these together.

**Tech Stack:** Vanilla JS (ES modules), Vite, Three.js, Node http server; tests with node:test + linkedom (`npm test`).

**Spec:** docs/superpowers/specs/2026-12-10-bonus-goals-design.md (and its parent, docs/superpowers/specs/2026-12-09-multiplayer-design.md)

## Global Constraints

- Top rule: if a feature can't be made safe for the host's PC, it is dropped. The only new message is `bonus` `{ token, count }`, `count` a whole number from 0 to 1000; fixed fields only; same body cap, same per-token limit (5 messages a second) as `finish`.
- `room.bonus` takes a count only from a player with `inRace` who has `finished` or `gave up`, and only when higher than the stored one; otherwise ignored with no error. Reset to 0 with the rest of progress when a race starts.
- Bonus goals only on a race night page whose race run has ended and whose player pressed Keep exploring. Solo play, daily races and race links are unchanged.
- Goals come only from Wikipedia articles through the game's existing loader (`getArticle` in main.js); never the host's link map.
- Race logic stays out of museum.js, geometry.js and textures.js.
- All player text goes into the page through `textContent` only.
- Exact copy: HUD `Bonus goal: <title>`; notice `Bonus goal reached! Next: <title>`; notice `Everyone's finished. Press Esc for the results.`; row suffix ` · N bonus` (only when N > 0; "bonus" never changes form).
- 2D screens keep the dark brown and gold look; notices reuse the existing notice box.
- Commits: separate `-m` flags; the last `-m` is exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

1. Solo Keep exploring (no race night): no bonus goal, no pause-screen results, no notice — exactly as today.
2. Wikipedia unreachable or an article failing to load while picking: no crash, no endless loop; the HUD shows no goal and the next article entered tries again.
3. The host starts the next race while an explorer is picking a goal or reporting a count: the page reloads (Part 4) and a late `bonus` from the old race is ignored by the server (the player is `racing` again).
4. Connection to the host lost while exploring: the pause-screen results show the lost-connection line, like the win screen's.
5. Reaching a bonus goal through a redirect or the back door counts once; walking back into it again does not count twice.

---

## File Structure

- `tools/race-server/room.js` — `room.bonus`, `bonus` in progress and snapshot.
- `tools/race-server/messages.js` — the `bonus` check.
- `tools/race-server/public-door.js` — the `bonus` route in `GUEST_ACTIONS` (server.js's `PRIVATE_ACTIONS` copies it for the host).
- `src/bonus-goals.js` (new) — picking goals, matching them, the copy.
- `src/screens.js` — `bonusText(n)`.
- `src/room-results.js` — bonus suffix, `everyoneDone`, results in any box.
- `src/race-tracker.js` — bonus suffix in the corner.
- `index.html`, `src/style.css`, `src/main.js`, `docs/DESIGN.md` — wiring.

### Task 1: The bonus message on the host's server

**Files:**
- Modify: `tools/race-server/room.js`, `tools/race-server/messages.js`, `tools/race-server/public-door.js`
- Test: `test/room.test.js`, `test/messages.test.js`, `test/public-door.test.js`

**Interfaces:**
- Produces: message type `bonus` with body `{ token, count }`; `room.bonus(token, count, now) -> {} | { error }`; snapshot players carry `bonus: number`.

- [ ] **Step 1: Write the failing tests**

In `test/room.test.js` (use the file's `RACE` and its join/publish/start pattern; `room.start(0)` makes `startsAt` 3000):

```js
test('bonus: counted after finishing or giving up, only upward', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  const b = room.join('Ana', 0);
  room.publish(RACE);
  room.start(0);
  assert.equal(room.snapshot(4000).players[0].bonus, 0);
  room.bonus(a.token, 2, 4000); // still racing: ignored
  assert.equal(room.snapshot(4000).players[0].bonus, 0);
  room.finish(a.token, 1, 5000);
  room.giveUp(b.token, 'Cat', 0, 5000);
  assert.deepEqual(room.bonus(a.token, 2, 6000), {});
  room.bonus(b.token, 1, 6000);
  room.bonus(a.token, 1, 7000); // lower: ignored
  const snap = room.snapshot(7000);
  assert.equal(snap.players[0].bonus, 2);
  assert.equal(snap.players[1].bonus, 1);
});
test('bonus: a new race resets it, and a late bonus from the old race is ignored', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.finish(a.token, 1, 5000);
  room.bonus(a.token, 3, 6000);
  room.start(10000);
  room.bonus(a.token, 4, 10500); // racing again: ignored
  assert.equal(room.snapshot(10500).players[0].bonus, 0);
});
test('bonus: unknown and removed tokens get errors; waiting players are ignored', () => {
  const room = createRoom();
  assert.deepEqual(room.bonus('f'.repeat(32), 1, 0), { error: 'unknown' });
  const a = room.join('Sam', 0);
  const v = room.version;
  room.bonus(a.token, 1, 0);
  assert.equal(room.version, v);
});
```

In `test/messages.test.js`:

```js
test('bonus: a whole count from 0 to 1000 with a token', () => {
  assert.deepEqual(checkMessage('bonus', { token: T, count: 3 }), { ok: true, value: { token: T, count: 3 } });
  assert.equal(checkMessage('bonus', { token: T, count: 0 }).ok, true);
  assert.equal(checkMessage('bonus', { token: T, count: 1000 }).ok, true);
  for (const count of [-1, 1001, 1.5, '3', null, undefined]) assert.equal(checkMessage('bonus', { token: T, count }).ok, false);
  assert.equal(checkMessage('bonus', { token: 'nope', count: 1 }).ok, false);
  assert.deepEqual(checkMessage('bonus', { token: T, count: 1, extra: 'x' }), { ok: true, value: { token: T, count: 1 } });
});
```

In `test/public-door.test.js`, following that file's existing request helpers: a guest who joined, with a race started and finished, POSTs `/room/bonus` `{ token, count: 2 }` and gets 200 `{ ok: true }`, and the next snapshot shows `bonus: 2` for them; a bad count gets 400.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test test/room.test.js test/messages.test.js test/public-door.test.js`
Expected: FAIL (`room.bonus is not a function`, `unknown message type`, 400 for `/room/bonus`).

- [ ] **Step 3: Implement**

- `room.js`: `resetProgress` sets `p.bonus = 0`; `room.bonus(token, count, now)` looks the token up (marking seen), and when `p.inRace && (p.status === 'finished' || p.status === 'gave up') && count > p.bonus` stores it and calls `changed()`; returns `{}` otherwise. Snapshot adds `bonus: p.bonus`.
- `messages.js`: `MAX_BONUS = 1000`; `bonus: (b) => (isToken(b.token) && isWhole(b.count, 0, MAX_BONUS) ? { token: b.token, count: b.count } : null)`.
- `public-door.js`: add `['bonus', (room, v, t) => reply(room.bonus(v.token, v.count, t), () => ({ ok: true }))]` to `GUEST_ACTIONS`, and add `bonus` to the routes comment there and in server.js.

- [ ] **Step 4: Run to verify they pass, then the whole suite**

Run: `node --test test/room.test.js test/messages.test.js test/public-door.test.js` then `npm test`
Expected: PASS, no failures.

- [ ] **Step 5: Commit**

```bash
git add tools/race-server test/room.test.js test/messages.test.js test/public-door.test.js
git commit -m "Race server: take a bonus goal count from players who are done" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Picking and matching bonus goals

**Files:**
- Create: `src/bonus-goals.js`
- Test: `test/bonus-goals.test.js`

**Interfaces:**
- Consumes: an article object as `fetchArticle` returns it: `{ title, sections: [{ blocks: [{ links: string[] }] }] }` (every block link becomes a door).
- Produces:
  - `doorTitles(article) -> string[]` — every link in every block, deduplicated, in order.
  - `pickBonusGoal(article, { getArticle, random = Math.random, tries = 3 }) -> Promise<string | null>`
  - `isBonusGoal(goal, doorTitle, loadedTitle) -> boolean` — true when `goal` equals either.
  - `BONUS_TEXT = { hud: (t) => \`Bonus goal: ${t}\`, picking: 'Bonus goal: …', reached: (next) => next ? \`Bonus goal reached! Next: ${next}\` : 'Bonus goal reached!', everyoneDone: "Everyone's finished. Press Esc for the results." }`

- [ ] **Step 1: Write the failing tests**

Build tiny article objects with a helper `art(title, links)` → `{ title, sections: [{ blocks: [{ links }] }] }` and a stub `getArticle` over a Map (missing titles reject). Use a fixed `random` (e.g. `() => 0`), and write each case so its expected answer holds whichever order the shuffle tries A's doors in.

```js
test('doorTitles: every block link once, in order', () => { /* two sections, a repeated link → deduped */ });
test('pick: two doors away, never A, A\'s own doors, or B', async () => {
  // A links [B, C]; B links [A, C, B, D]; expect 'D'
});
test('pick: a door with nothing new is skipped for the next door', async () => {
  // A links [B, C]; B links [A, C]; C links [E]; expect 'E'
});
test('pick: a door that fails to load is skipped', async () => {
  // A links [Missing, C]; C links [F]; expect 'F'
});
test('pick: falls back to one of A\'s own doors after the tries run out', async () => {
  // A links [B]; B links [A]; expect 'B'
});
test('pick: an article with no doors gives null', async () => { /* expect null */ });
test('pick: loads at most `tries` articles', async () => {
  // A links [B1..B6], each linking only back to A; count getArticle calls === 3
});
test('isBonusGoal: through a redirect or by name', () => {
  assert.equal(isBonusGoal('Octopi', 'Octopi', 'Octopus'), true);
  assert.equal(isBonusGoal('Octopus', 'Octopi', 'Octopus'), true);
  assert.equal(isBonusGoal('Squid', 'Octopi', 'Octopus'), false);
  assert.equal(isBonusGoal(null, 'Octopi', 'Octopus'), false);
});
test('copy', () => {
  assert.equal(BONUS_TEXT.hud('Squid'), 'Bonus goal: Squid');
  assert.equal(BONUS_TEXT.reached('Ink'), 'Bonus goal reached! Next: Ink');
  assert.equal(BONUS_TEXT.reached(null), 'Bonus goal reached!');
  assert.equal(BONUS_TEXT.everyoneDone, "Everyone's finished. Press Esc for the results.");
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test test/bonus-goals.test.js`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/bonus-goals.js`**

`pickBonusGoal`: shuffle A's doors with `random`; for up to `tries` of them, load B (a rejected load is skipped), and pick (with `random`) among B's doors that are not A's title, not one of A's doors and not B's title (compare against both the door name and B's loaded title). None found → a random door of A, or `null` if A has none. No DOM, no imports from main.js.

- [ ] **Step 4: Run to verify they pass, then the whole suite**

Run: `node --test test/bonus-goals.test.js` then `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/bonus-goals.js test/bonus-goals.test.js
git commit -m "Bonus goals: pick one two doors away, and know when you reach it" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Bonus counts on the results and corner; results in any box

**Files:**
- Modify: `src/screens.js`, `src/room-results.js`, `src/race-tracker.js`, `index.html`, `src/style.css`
- Test: `test/screens.test.js`, `test/room-results.test.js`, `test/race-tracker.test.js`

**Interfaces:**
- Consumes: snapshot players' `bonus` (Task 1).
- Produces:
  - `bonusText(n) -> string` in screens.js: `''` for 0/missing, else `` ` · ${n} bonus` ``.
  - `resultRows` detail gains `bonusText(p.bonus)` for finished and gave-up rows.
  - `trackerRows` detail gains `bonusText(p.bonus)` for finished and gave-up players.
  - `everyoneDone(snapshot) -> boolean` in room-results.js: at least one `inRace` player and none of them with status `racing` (`left` doesn't hold it back; not-in-race players don't count).
  - `showResults(rows, box = document.getElementById('room-results'))`, `hideResults(box = …same)`; `resultsNote(text)` now sets or removes the line in **every** `.room-results` box.
  - `index.html`: a second results box `<div id="pause-results" class="room-results hidden"><div class="path-heading">Race night</div><ol class="room-results-list"></ol></div>` inside `#start-screen`, right after `#race-status`; `#room-results` also gets `class="room-results hidden"`. Style `#pause-results` like `#room-results` (shared `.room-results` rules).

- [ ] **Step 1: Write the failing tests**

```js
// screens.test.js
test('bonusText', () => {
  assert.equal(bonusText(0), '');
  assert.equal(bonusText(undefined), '');
  assert.equal(bonusText(1), ' · 1 bonus');
  assert.equal(bonusText(3), ' · 3 bonus');
});
// room-results.test.js (use the file's P and snap helpers)
test('results: bonus counts after done players', () => {
  const rows = resultRows(snap([P(1, 'Sam', { status: 'finished', time: 252000, trips: 3, bonus: 2 }), P(2, 'Ana', { status: 'gave up', trips: 1, bonus: 1 }), P(3, 'Bo', { bonus: 0 })]), 9);
  assert.equal(rows[0].detail, '4:12 · 3 trips · 2 bonus');
  assert.equal(rows[2].detail, 'gave up · 1 trip · 1 bonus');
  assert.equal(rows[1].detail, 'racing');
});
test('everyoneDone: nobody in the race still racing', () => {
  assert.equal(everyoneDone(snap([P(1, 'A', { status: 'finished', time: 1 }), P(2, 'B', { status: 'left' })])), true);
  assert.equal(everyoneDone(snap([P(1, 'A', { status: 'finished', time: 1 }), P(2, 'B')])), false);
  assert.equal(everyoneDone(snap([P(1, 'A', { status: 'gave up' }), P(2, 'B', { inRace: false, status: 'waiting' })])), true);
  assert.equal(everyoneDone(snap([])), false);
  assert.equal(everyoneDone(null), false);
});
test('results: drawn into the pause box too; the note goes in both', () => {
  const pause = document.getElementById('pause-results');
  showResults([{ id: 1, place: '1.', name: 'Sam', detail: '0:10 · 1 trip' }], pause);
  assert.equal(pause.querySelectorAll('li').length, 1);
  assert.equal(pause.classList.contains('hidden'), false);
  resultsNote('Lost');
  assert.equal(document.querySelectorAll('.room-results .results-note').length, 2);
  resultsNote(null);
  assert.equal(document.querySelectorAll('.results-note').length, 0);
  hideResults(pause);
  assert.equal(pause.classList.contains('hidden'), true);
});
// race-tracker.test.js
test('tracker: a done player shows their bonus count', () => {
  // finished with bonus 2 → 'Finished · 4:12 · 3 trips · 2 bonus'; gave up with bonus 0 → 'Gave up · 1 trip'
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test test/screens.test.js test/room-results.test.js test/race-tracker.test.js`
Expected: FAIL (`bonusText`/`everyoneDone` not exported, no `#pause-results`).

- [ ] **Step 3: Implement** as in the Interfaces block. Existing calls (`showResults(rows)`, `hideResults()`) keep working by the defaults.

- [ ] **Step 4: Run to verify they pass, then the whole suite**

Run: `node --test test/screens.test.js test/room-results.test.js test/race-tracker.test.js` then `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/screens.js src/room-results.js src/race-tracker.js index.html src/style.css test/screens.test.js test/room-results.test.js test/race-tracker.test.js
git commit -m "Results: bonus counts, and a results box for the pause screen" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: Wire bonus goals, pause results and the notice into the game

**Files:**
- Modify: `src/main.js`, `docs/DESIGN.md`

**Interfaces:**
- Consumes: Task 2's `pickBonusGoal`, `isBonusGoal`, `BONUS_TEXT`; Task 3's `showResults(rows, box)`, `hideResults(box)`, `everyoneDone`, `resultRows`; existing `nightRace` (`{ client, meId, run, friend, snapshot }`), `getArticle`, `showNotice` + `placeNotices`, `sound.play('finish')`, `updateHud`, `travel`.
- Produces: none (last task).

main.js has no unit tests; keep logic in the Task 2–3 modules and these changes thin.

- [ ] **Step 1: Explorer state.** A page is a **night explorer** when `run === null && nightRace?.run?.finished`. Add one object `bonus = { goal: null, count: 0, picking: false, toldDone: false }` (module-level, `null` until Keep exploring starts it).

- [ ] **Step 2: Keep exploring.** In the Keep exploring handler, read `const night = nightRace?.run?.finished` before `run = null`. If `night`: create `bonus`, show `#pause-results` with `resultRows(nightRace.snapshot, nightRace.meId)` (when there is a snapshot), start a pick from the current article (`getArticle(museum.title)` then `pickBonusGoal(article, { getArticle })`), and if `everyoneDone(nightRace.snapshot)` show `BONUS_TEXT.everyoneDone` once (`bonus.toldDone = true`). Not night: nothing new (solo unchanged).

- [ ] **Step 3: Picking.** One helper `pickFrom(article)`: sets `picking = true`, `goal = null`, awaits `pickBonusGoal` (a rejection → `null`), then sets `goal`, `picking = false`, calls `updateHud()`, and returns the goal. Ignore the result if `bonus` was replaced or the page left the night meanwhile (compare the object).

- [ ] **Step 4: Reaching a goal.** In `travel()`, after `enterMuseum(...)` and outside the `if (run && !run.finished)` block: if night explorer and `bonus` is set:
  - `isBonusGoal(bonus.goal, door.title, article.title)` → clear `bonus.goal` first (so re-entering can't count twice), `sound.play('finish')`, `bonus.count++`, `nightRace.client.report('bonus', { count: bonus.count })`, then `pickFrom(article)` and on its result `showNotice(BONUS_TEXT.reached(next))` + `placeNotices()`.
  - else if `!bonus.goal && !bonus.picking` → `pickFrom(article)` (the retry from Review Focus 2).
  - The portal (back to the rotunda) never counts or picks.

- [ ] **Step 5: HUD.** In `updateHud()`, when `run` is null and `bonus` is set on a night explorer, the goal line is `BONUS_TEXT.hud(bonus.goal)` when set, `BONUS_TEXT.picking` while picking, else empty. The race goal line is unchanged.

- [ ] **Step 6: Snapshots.** In `onRaceSnapshot`, after `nightRace.snapshot = snapshot`: if night explorer, `showResults(resultRows(snapshot, nightRace.meId), pauseResults)`; and if `bonus && !bonus.toldDone && everyoneDone(snapshot)`, show `BONUS_TEXT.everyoneDone` with `placeNotices()` and set `toldDone`. `onRaceStatus` already calls `resultsNote`, which now reaches both boxes. On `'removed'` (nightRace becomes null) also `hideResults(pauseResults)` and set `bonus = null`.

- [ ] **Step 7: Check the existing flows.** `finishRace()` hides `#pause-results` (a new race run's win screen shows its own box); New race / Back to race setup / next race all reload, so no extra cleanup. Make sure `showPath()` / `placeTracker()` still position the centred column with the pause box visible (the box sits in the column, after `#race-status`).

- [ ] **Step 8: DESIGN.md.** Add a "Bonus goals" entry under the race night section: what explorers get, the `bonus` message and its checks, and that a refresh while exploring still leaves the night.

- [ ] **Step 9: Verify**

Run: `npm test` then `npx vite build --outDir C:/Users/edwye/AppData/Local/Temp/wm-bonus-dist --emptyOutDir`
Expected: all tests pass; build succeeds. (Build elsewhere than `dist/`: the owner may have a race night running that serves `dist/`. Start no servers.)

- [ ] **Step 10: Commit**

```bash
git add src/main.js docs/DESIGN.md
git commit -m "Race night: bonus goals while exploring, results on the pause screen" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

# Multiplayer Part 4: Results, Next Race, Late Joiners and Dropouts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the race night:
- the win screen shows the room's results, filling in as others finish;
- the host's next Start brings everyone back for a 3-2-1, whatever they were doing;
- someone who refreshes or reopens the invite link mid-race is put back in the race;
- someone gone for a minute shows as "left".

**Architecture:**
- The server gets one change: a timer every 5 s announces when a player crosses the 60-second "left" line, so everyone's lists update without anyone else moving.
- In the browser, `room-night.js` decides what a page does from each snapshot. The rule covers every case the same way, including a page opened during the countdown or after a refresh:
  - **wait:** stay in the waiting room;
  - **count down:** show the 3-2-1, then race;
  - **resume:** step back into the race already running;
  - **next race:** the host started a new race while this page was racing.
- **Next race** clears the saved run and reloads the page. The reloaded page lands in the waiting room and joins the countdown, or the race if the countdown is already over. The game already uses this "reload and keep the sound" path for New race.
- A new `src/room-results.js` draws the results list on the win screen, as plain text only.

**Tech Stack:** Vanilla JS ES modules (Vite), node:test + linkedom, Node `http` server from Part 1. No new packages.

**Spec:** docs/superpowers/specs/2026-12-09-multiplayer-design.md. This plan covers "The race night, step by step" steps 6 and 7, all of "Joining late, dropping out", "Built in four parts" item 4, and the call "Starting the next race is allowed any time".

## Global Constraints

- **The top rule:** "if a feature can't be made safe for the host's PC, the feature is dropped." No new routes and no new message types. No server limit gets looser. The server's new timer does a fixed, small amount of work: at most 8 players every 5 s.
- **Player text is only ever shown as plain text** (`textContent`, never HTML), everywhere: "names in the waiting room, tracker, notices and results; article titles from other players too."
- **Results (spec, step 6), verbatim:** "Finishers by time, then those who gave up, then those who left; players still racing show as racing. Keep exploring works as today."
- **Next race (spec, step 7), verbatim:** "everyone in the room goes back to the waiting room for it, whatever they were doing." Also: "An unfinished run is dropped without asking; the host's Start button says how many are still racing."
- **Dropping out (spec), verbatim:** "your place is kept. Opening the invite link again on the same browser puts you back where you were, like a refresh today. Someone who doesn't come back within a minute shows as **left** on the results (they can still come back and finish)."
- **Server stops (spec), verbatim:** "friends see a clear 'Lost the connection to the host' message instead of a frozen game."
- **Solo play works exactly as today:** `npm run race`, race links and the daily race online. With no room, nothing new shows.
- **No new packages.** Race logic stays out of `museum.js`, `geometry.js` and `textures.js`.
- **The 2D screens are dark brown and gold.** The results list follows the win screen's existing styles.
- **Commits** use separate `-m` flags; the last one is exactly `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Work on main; never push.

## Calls made in this plan (Claude's)

- **Results order:** finishers by time, then players still racing, then those who gave up, then those who left. The spec orders the first, third and fourth groups and doesn't place "racing"; racers go second because they can still finish ahead of anyone below them.
  - Within each group, players keep join order, except finishers, who go by time.
  - Equal finishing times share a place: 1, 1, 3.
- **You appear in the results,** marked "(you)". Only players in this race are listed; late joiners aren't.
- **"Still racing" on the host's Start button** counts players whose status is `racing` or `left`. Someone who left can still come back and finish.
- **Reopening the invite link mid-race** puts you back in the race at its start museum, with the shared clock still running.
  - Your exact spot comes back only after a refresh of the same tab, because that's where today's refresh save lives.
  - A reopened tab doesn't have that save, so its trips start from 0 again.
- **Next race reloads the page,** and the reloaded page joins the countdown.
  - If the reload outlasts the 3-2-1, the player steps straight into the running race on the shared clock: the same "resume" path a refresh uses.
- **No notice when someone leaves.** The spec only asks for "left" on the results; the tracker already shows `Left`.
- **Removed by the host mid-race:** the corner shows the removed message, and the run carries on solo. The server already refuses that player's reports.
- **The host's page now shows connection notices too.** Part 2 only wired them for friends.

## Review Focus

1. **The host presses Start while a friend is on the win screen, exploring, or partway through a door.**
   - The friend's page goes back for the countdown, and the old run is gone.
   - If the reload is slow, they land in the race already running, never stuck in the waiting room.
   - Tests: Task 3 (`next race` and `resume after the countdown`).
2. **Refreshing mid-race.**
   - The same tab comes back to the same spot, with the corner and reports working.
   - A saved run from an earlier race of the night is never restored into a newer one.
   - Refreshing on the results screen shows the results again.
   - Tests: Task 3 (resume, and an old race).
   - Task 4 decides which saved run to use: the saved run's `room` must match the race's `startsAt`.
3. **A player who left, then comes back and finishes.**
   - The lists show "left", and later the finish, with the version moving each time.
   - Test: Task 1 (`tick`).
4. **A late joiner during a race.**
   - They aren't pulled in, and they're not in the tracker or the results.
   - They're in the next race.
   - Tests: Task 2 (results skip `inRace: false`) and Task 3 (`a late joiner waits`).
5. **Results edge cases.**
   - Two equal times share a place.
   - A name that looks like HTML stays text.
   - Someone who left shows no time.
   - Test: Task 2.

---

### Task 1: Server: tell everyone when someone becomes "left"

**Files:**
- Modify: `tools/race-server/room.js` and `tools/race-server/night.js`
- Test: `test/room.test.js` and `test/night.test.js`

**Interfaces:**
- Produces:
  - `room.tick(now) -> void`. It works out the set of player ids the snapshot would show as `left` at `now`. If that set differs from the last tick's set, it calls `changed()`, so the version goes up and held waits are answered. Otherwise it does nothing. It is pure logic with no timers.
  - `startLeftTicker(room, { every = 5000, now = Date.now, setInterval = globalThis.setInterval, clearInterval = globalThis.clearInterval } = {}) -> stop()`, exported from `night.js`. It calls `room.tick(now())` every `every` ms; the interval is `unref`'d when the handle has `unref`. `stop()` clears it.
  - `night.js` main starts it right after `createRoom()`.

- [ ] **Step 1: Write the failing tests** in `test/room.test.js`:
  - `tick announces a player becoming left, and coming back`:
    - Set up: `createRoom({ leftAfterMs: 60000 })`; a host and Sam join at 0; `publish`; `start(0)`; then the host is seen at 61000 (`room.seen`). Record `v = room.version`.
    - `room.tick(61000)`: the version is `v + 1`, and the snapshot shows Sam `left`.
    - `room.tick(62000)` again: no change.
    - `room.seen(samToken, 63000)` then `room.tick(63000)`: the version goes up again, and Sam shows `racing`.
  - `tick ignores players who finished or are waiting`: a finished player not seen for 120 s doesn't change the version on `tick`.

  In `test/night.test.js`:
  - `the left ticker ticks and stops`:
    - pass a fake `setInterval` that records `(fn, ms)` and returns a handle, and a fake `clearInterval`;
    - `ms` is 5000, and calling `fn` calls `room.tick` with `now()`;
    - `stop()` calls `clearInterval` with that handle.

- [ ] **Step 2: Run** `node --test test/room.test.js test/night.test.js`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** `room.tick`, `startLeftTicker`, and the call in `night.js` main.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Race server: announce players who left".

---

### Task 2: Results list, the Start button's count, and the corner's note

**Files:**
- Create: `src/room-results.js`
- Modify: `index.html`. Inside `#win .win-box`, right after `.win-stats`, add:
  ```html
  <div id="room-results" class="hidden"><div class="path-heading">Race night</div><ol class="room-results-list"></ol></div>
  ```
- Modify: `src/style.css`:
  - `.room-results-list` rows use the win screen's text colours.
  - Each `li` holds three spans: `.result-place`, `.result-name` and `.result-detail`.
  - Names are cut with `text-overflow: ellipsis`, and the list has a `max-height` with `overflow-y: auto`.
- Modify: `src/room-view.js` (add `startLabel`, and use it in `showHostRoom`) and `src/race-tracker.js` (add `trackerNote`).
- Test: `test/room-results.test.js`, `test/room-view.test.js` and `test/race-tracker.test.js`.

**Interfaces:**
- Consumes: `formatTime` from `src/race.js` and `tripsText` from `src/screens.js`.
- Produces (pure functions):
  - `resultRows(snapshot, meId) -> [{id, place, name, detail}]`:
    - Only players with `inRace`. Order: finished by `time` (ties keep join order), then `racing`, then `gave up`, then `left`.
    - `place`: finishers get `'1.'`, `'2.'` and so on, and equal times share a place (`'1.'`, `'1.'`, `'3.'`). Everyone else gets `'–'`.
    - `name`: the player's name, plus `' (you)'` for `meId`.
    - `detail`, by status:
      - finished: `${formatTime(time)} · ${tripsText(trips)}`
      - racing: `racing`
      - gave up: `gave up · ${tripsText(trips)}`
      - left: `left`
  - `startLabel(snapshot) -> string`: counts players with `inRace` and status `racing` or `left`.
    - 0 gives `'Start race for everyone'`.
    - 1 gives `'Start race for everyone (1 still racing)'`.
    - n gives `'Start race for everyone (n still racing)'`.
- Produces (DOM):
  - `showResults(rows)` fills `.room-results-list` with one `li` per row (three spans, filled with `textContent`) and shows `#room-results`.
  - `hideResults()` hides it.
  - `showHostRoom(snapshot, meId, opts)` now also sets `#start-race`'s `textContent` to `startLabel(snapshot)`.
  - `trackerNote(text | null)`, in `race-tracker.js`: a single `.tracker-note` line at the top of `#players`, filled with `textContent`, which also shows the box. `null` removes the line, and the box hides again if it then has no rows. `showTracker(rows)` keeps an existing note.

- [ ] **Step 1: Write the failing tests:**
  - `results: order and wording`. The snapshot holds, in join order:
    - Ann, finished in 300000 ms with 4 trips;
    - me (id 2), racing;
    - Sam, finished in 252000 ms with 3 trips;
    - Riley, gave up with 2 trips;
    - Max, left;
    - Lee, `inRace: false`.

    The rows are:

    | Place | Name | Detail |
    |---|---|---|
    | `1.` | Sam | `4:12 · 3 trips` |
    | `2.` | Ann | `5:00 · 4 trips` |
    | `–` | me `(you)` | `racing` |
    | `–` | Riley | `gave up · 2 trips` |
    | `–` | Max | `left` |

    Lee is absent.
  - `results: equal times share a place`: two finishers at 60000 ms and one at 70000 ms give the places `1.`, `1.` and `3.`.
  - **Review Focus 5** — `results: names stay text`: a name of `<img src=x onerror=alert(1)>`, after `showResults`, leaves no `img` in `#room-results`, and the text is there literally.
  - `the Start button counts who's still racing`:
    - 0 racing gives `'Start race for everyone'`;
    - one racing plus one left gives `'(2 still racing)'`;
    - one racing gives `'(1 still racing)'`;
    - finished, gave-up and not-in-race players don't count.
    - In `test/room-view.test.js`, after `showHostRoom`, `#start-race`'s text equals `startLabel(snapshot)`.
  - `the corner's note`:
    - `trackerNote('Lost the connection to the host.')` with no rows shows `#players` with that text;
    - `showTracker(rows)` afterwards keeps the note above the rows;
    - `trackerNote(null)` with no rows hides the box;
    - an HTML-looking note stays text.

- [ ] **Step 2: Run** `node --test test/room-results.test.js test/room-view.test.js test/race-tracker.test.js`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the functions above, plus the `index.html` and `style.css` changes.

- [ ] **Step 4: Run** `npm test`, then `npx vite build`. Expected: all pass, and it builds.

- [ ] **Step 5: Commit** with the message "Multiplayer: results list, Start count, corner note (plain text only)".

---

### Task 3: What a page does with each snapshot (`src/room-night.js`)

**Files:**
- Modify: `src/room-night.js`
- Test: `test/room-night.test.js`

**Interfaces:**
- Produces: `createRoomNight({ …, onRace, onResume = () => false, onNextRace = () => {}, onRaceStatus = () => {} })`.
  - `onRace(race, startedAt, startsAt)`: as today, plus `startsAt`, the server's start time, which names this race.
  - `onResume(race, startedAt, startsAt, me) -> boolean`: the page should step back into a race already running. It returns true if the page did, and racing begins. False means stay in the waiting room.
  - `onNextRace()`: the host started a new race while this page was racing. It is called once; after it, `handle` ignores everything.
  - `onRaceStatus(s)`: the client's status while racing (`'lost' | 'ok' | 'removed'`). `'unknown'` while racing is passed on as-is.

The first-snapshot rule replaces "whatever started before we arrived isn't ours". For each snapshot while not racing, with `me` as my player:
1. If `me?.inRace`, the snapshot has a race, and `startsAt` isn't the last one this page acted on:
   - if `startsAt` is still ahead on the server's clock, count down (as today);
   - otherwise call `onResume(race, startsAt - offset, startsAt, me)`. If it returns true, hide the room and set `racing = true`; if false, remember this `startsAt` and draw the waiting room.
2. Otherwise draw, as today.

While racing, a snapshot whose `startsAt` is not null and differs from the race's calls `onNextRace()`. Any other snapshot goes to `onRaceSnapshot`, as today.

- [ ] **Step 1: Write the failing tests:**
  - **Review Focus 2** — `a page opened during the race steps back in`:
    - the first snapshot has me `inRace`, `racing`, with `startsAt` 2 s in the past (server clock);
    - `onResume` is called with `(race, startsAt - offset, startsAt, me)` and returns true;
    - `showWaiting` isn't called, and later snapshots go to `onRaceSnapshot`.
  - `a page opened during the countdown counts down` (the deferred Part 2 case): the first snapshot has `startsAt` 2 s ahead, so the countdown shows `2`, then `onRace` is called.
  - `resume refused: the waiting room`:
    - `onResume` returns false, so `showWaiting` is called;
    - a repeat of the same snapshot doesn't call `onResume` again;
    - a newer `startsAt` (ahead) counts down.
  - **Review Focus 4** — `a late joiner waits`: me with `inRace: false` during a running race. Neither `onResume` nor `onRace` is called, and `showWaiting` is.
  - **Review Focus 1** — `next race while racing`:
    - after `onRace`, a snapshot with a new `startsAt` calls `onNextRace` once;
    - two more snapshots call nothing (no `onRaceSnapshot`, no second `onNextRace`);
    - a snapshot with the same `startsAt` still goes to `onRaceSnapshot`.
  - `statuses while racing go to the race`: `'lost'`, then `'ok'`, while racing call `onRaceStatus` with each and never `showRoomMessage`.
  - The existing tests keep passing. Update only those that relied on "a race that started before the first snapshot is ignored", and list them in the report.

- [ ] **Step 2: Run** `node --test test/room-night.test.js`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the change.

- [ ] **Step 4: Run** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit** with the message "Race night: step back in, join a countdown, go back for the next race".

---

### Task 4: The game side: results, next race, refresh, and lost connection (`src/main.js`)

**Files:**
- Modify: `src/main.js` and `docs/DESIGN.md` (a "Multiplayer Part 4" entry, with how to test using `race-local`)

**Interfaces:**
- Consumes:
  - Task 2: `resultRows`, `showResults`, `hideResults`, `trackerNote`, and `ROOM_TEXT` from `room-view.js`.
  - Task 3: `onRace(race, startedAt, startsAt)`, `onResume`, `onNextRace` and `onRaceStatus`.
- Wiring:
  - **Which race a run belongs to:** `run.room = startsAt`, set for runs that `onRace` and `onResume` start. It is saved with the run by the existing saver.
  - **Opening the page:**
    - When the saved run has `run.room`, don't restore it straight away. Go through the room check (the setup branch, `findRoom`) first.
    - If there's no room, restore it as today (solo).
    - If there is a room, keep the saved state for `onResume`.
  - **`onResume(race, startedAt, startsAt, me)`:**
    - if the saved run's `room === startsAt`: restore it (`restore(saved)`; this shows the win screen if it was finished), and then, if it isn't finished, report `enter {title: museum.title, trips: run.trips.length}`;
    - else if `me.status` is `racing` or `left`: `startRace(race, startedAt)`;
    - else: return false.
    - Whenever it resumes, it sets `nightRace` to `{client, run}` and returns true.
  - **`onNextRace()`:** `saver.leave()`, then `reloadKeepingSound(() => location.reload())`.
  - **Results:**
    - keep the newest race snapshot in `nightRace.snapshot`;
    - `finishRace()` in a race night calls `showResults(resultRows(nightRace.snapshot, meId))`;
    - `onRaceSnapshot` redraws them while the win screen is showing;
    - in solo play `#room-results` stays hidden.
  - **Win screen buttons in a race night:**
    - friends see "New race" relabelled `Back to the waiting room`; it behaves the same (clears the save and reloads);
    - the host's "New race" stays as it is.
  - **Connection:**
    - `onRaceStatus('lost')` calls `trackerNote(ROOM_TEXT.lost)`, and `'ok'` calls `trackerNote(null)`;
    - `'removed'` calls `trackerNote(ROOM_TEXT.removed)` and sets `nightRace = null`, so nothing more is reported;
    - `hostNight` now also wires `client.onStatus(night.status)`.
- No new tests are needed in this task beyond the playtest: main.js has no unit tests. Everything it calls is tested in Tasks 2 and 3.

- [ ] **Step 1: Implement** the wiring above.

- [ ] **Step 2: Run** `npm test`, then `npx vite build`. Expected: all pass, and it builds.

- [ ] **Step 3: Playtest on this PC** with `npm run race-local`: the host at `localhost:8787` and a friend at `127.0.0.1:8788`.
  - **Results:**
    - start Octopus → Cephalopod;
    - the friend gives up, so the friend's win screen shows the results with the host `racing`;
    - finish the host (or send the host's `finish`), and the friend's list updates to `1. Host …` and `– Sam (you) gave up · 0 trips`.
  - **Next race:** with the friend on the win screen, the host's page shows `(1 still racing)` only while someone's racing. The host presses Start, and the friend's page reloads into the 3-2-1, then the new race.
  - **Refresh mid-race:** the friend refreshes, comes back on the same article with the corner, and their trips still reach the host.
  - **Reopen:** the friend closes the tab and reopens the invite link. They're back in the race at the start museum, with the clock still running.
  - **Left:** with the tab closed for more than 60 s, the host's corner shows `Left` within about 5 s more.
  - **Late joiner:** a third private window joins mid-race, sees "A race is on. You'll join the next one.", and is in the next race.
  - **Lost:** stop the server. The friend's corner shows the lost-connection line within a few seconds.
  - **Solo:** `npm run race` and a solo race show no results block.
  - Stop only the processes this step started.

- [ ] **Step 4: Commit** with the message "Multiplayer: results, next race, refresh and rejoin in the game", including the DESIGN.md entry.

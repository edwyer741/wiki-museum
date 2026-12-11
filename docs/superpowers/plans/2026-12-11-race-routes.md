# Race Routes on the Results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the race-night results (win screen and pause screen), clicking a finished or gave-up player's name opens their whole route.

**Architecture:** The room on the host's PC records each racing player's route from the `enter` messages it already receives, and puts it in the snapshot only once that player is done. The client's results list turns those players' names into toggle buttons that show the route under the row, keeping open routes open across live redraws.

**Tech Stack:** Node (node:test), plain DOM, linkedom for tests. Run tests with `npm test`.

**Spec:** docs/superpowers/specs/2026-12-11-race-routes-design.md

## Global Constraints

- A route shows every step, wrong turns and backtracking included (no tidying), except one retried message: a title equal to the route's last title is not added again.
- A route is in the snapshot only for players whose status is `finished` or `gave up`. Racing and waiting players' snapshots carry `route: null`, `routeMore: 0`.
- Route cap: 300 titles kept per route; titles past that are counted, not stored. Shown as `… and N more`.
- Route text: titles joined by ` → `.
- No new message type, no change to `tools/race-server/messages.js` or `public-door.js`.
- Player text goes on screen through `textContent` only.
- Race logic stays out of museum.js, geometry.js and textures.js.
- Screens' colours: dark brown and gold (existing `.room-results` palette: `#fff4d8` text, `#f0d080`/`#c89040` gold).
- Commits: separate `-m` flags; the last `-m` is exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A client's `enter` retry (same title twice in a row) must not show `X → X` — Task 1 test.
2. A route open on the pause screen must stay open when someone else finishes and the list redraws — Task 2 test.
3. Clicking a name on the pause screen must not resume the game (main.js's start-screen click handler already returns for `.room-results` targets; keep the buttons inside that box) — Task 2 test that the button is inside `.room-results`.
4. Article titles that look like HTML stay text in the route — Task 2 test.
5. A route longer than 300 shows the first 300 and `… and N more` — Task 1 and Task 2 tests.

---

### Task 1: The room records routes

**Files:**
- Modify: `tools/race-server/room.js` (`resetProgress`, `room.enter`, `room.snapshot`)
- Test: `test/room.test.js`

**Interfaces:**
- Produces: each snapshot player gets `route` (array of titles, or `null` when not done) and `routeMore` (whole number ≥ 0, titles past the cap; `0` when not done).

- [ ] **Step 1: Write the failing tests** in `test/room.test.js`, following the file's existing setup (join, host-join, publish, start, advance `now` past the countdown):

  - `routes: recorded from enters, shown only once done` — a player enters `Octopus`, `Mollusca`, `Snail`, `Mollusca`, `Cephalopod`; while racing, their snapshot has `route === null` and `routeMore === 0`; after `finish`, `route` deep-equals `['Octopus','Mollusca','Snail','Mollusca','Cephalopod']`.
  - `routes: a repeated title in a row is added once` — enters `Octopus`, `Octopus`, `Squid` → route `['Octopus','Squid']`.
  - `routes: frozen after finishing or giving up` — after `giveUp`, a further `enter('Ink')` leaves the route unchanged; the gave-up player's route is in the snapshot.
  - `routes: a new race clears them` — after `start()` again, that player's route is `null` and a fresh enter starts a new route.
  - `routes: capped at 300, the rest counted` — 350 distinct enters (`T0`…`T349`), then finish → `route.length === 300`, `route[299] === 'T299'`, `routeMore === 50`.

- [ ] **Step 2: Run** `npm test` — Expected: the five new tests FAIL (route undefined).

- [ ] **Step 3: Implement.** In `resetProgress`, set `p.route = []` and `p.routeMore = 0`. In `room.enter`, inside the existing not-finished/not-gave-up branch, only when `racing(p)`: skip if `title` equals the last stored title; otherwise push while `p.route.length < 300`, else `p.routeMore++`. (A player past the cap whose next title repeats the 300th is skipped too; that's fine.) In `room.snapshot`, add `route: done ? [...p.route] : null` and `routeMore: done ? p.routeMore : 0`, where `done` is `p.status === 'finished' || p.status === 'gave up'` (use `p.status`, not the shown status). Keep the cap as a named constant `MAX_ROUTE = 300`.

- [ ] **Step 4: Run** `npm test` — Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add tools/race-server/room.js test/room.test.js
git commit -m "Race night: the room records each player's route" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Click a name to open the route

**Files:**
- Modify: `src/room-results.js` (`resultRows`, `showResults`; add `routeText`)
- Modify: `src/style.css` (`.room-results` section)
- Modify: `docs/DESIGN.md` (one short entry, in the style of the existing ones)
- Test: `test/room-results.test.js`

**Interfaces:**
- Consumes: snapshot players' `route` and `routeMore` from Task 1 (absent fields treated as `null` / `0`).
- Produces: `routeText(route: string[], more: number) -> string`; each row from `resultRows` gains `route` (array or `null`) and `more` (number).

- [ ] **Step 1: Write the failing tests** in `test/room-results.test.js` (extend the `P` helper usage with `route`/`routeMore`):

  - `routeText: arrows, and the rest counted` — `routeText(['Octopus','Squid'], 0) === 'Octopus → Squid'`; `routeText(['A','B'], 50) === 'A → B … and 50 more'`.
  - `results: rows carry routes for done players only` — a finished player with `route: ['Tea','Coffee']` gives `row.route` deep-equal to that; a racing player gives `row.route === null`.
  - `results: a done player's name is a button that opens the route` — after `showResults`, the finished player's `li` has a `button.result-name` inside `.room-results`; clicking it shows a `.result-route` with text `Tea → Coffee` and sets `aria-expanded="true"`; clicking again hides it (`hidden` class) and sets `aria-expanded="false"`. A racing player's name is a plain `span.result-name`, with no button.
  - `results: an open route stays open when the list redraws` — open a player's route in the pause box, call `showResults` again on that box with new rows (another player now finished) → the first player's route is still shown.
  - `results: route titles stay text` — a route `['<b>x</b>']` renders as the literal text, with no `b` element.

- [ ] **Step 2: Run** `npm test` — Expected: the new tests FAIL.

- [ ] **Step 3: Implement.**
  - `resultRows` adds `route: Array.isArray(p.route) ? p.route : null` and `more: p.routeMore ?? 0` to each row.
  - `showResults(rows, box)`: keep a per-box set of open player ids (a module-level `WeakMap` from box to `Set`). For a row with a route, the name is a `<button type="button" class="result-name">` with `aria-expanded`, and the `li` also gets a `div.result-route` (text from `routeText`) that has the `hidden` class unless the row's id is in the open set. Clicking the button toggles the id in the set, the `hidden` class and `aria-expanded`, without redrawing the list. Rows without a route render as today.
  - CSS: `.room-results-list li` gets `flex-wrap: wrap`; `.result-route` takes the full width (`flex-basis: 100%`), wraps long text, sits a little indented, smaller and in gold (`#f0d080`); `button.result-name` loses the default button look (no background or border, inherits font and colour, text-align left, pointer cursor) and shows a small `▸` before the name, `▾` when open, with a gold underline on hover and on keyboard focus.
  - `docs/DESIGN.md`: one entry saying the results show each done player's route on click, every step included, recorded by the host's PC from the rooms entered, shown only once that player is done, capped at 300.

- [ ] **Step 4: Run** `npm test` — Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/room-results.js src/style.css docs/DESIGN.md test/room-results.test.js
git commit -m "Race night: click a name on the results to see their route" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

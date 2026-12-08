# Daily Race Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One race a day, the same for everyone, shown on the setup screen with a Play button, getting harder through the week.

**Architecture:** `npm run daily` (host's PC, link map loaded) fills `public/daily.json` with a year of pairs. The game fetches `./daily.json` at start-up; `src/daily.js` turns today's entry into an ordinary race object, and `showSetup` shows it in a box above the setup rows.

**Tech Stack:** Vite, plain ES modules, node:test + linkedom.

**Spec:** docs/superpowers/specs/2026-12-07-daily-race-design.md

## Global Constraints

- Weekday levels: Mon easy, Tue easy, Wed medium, Thu medium, Fri hard, Sat hard, Sun extreme.
- "Today" is the player's local date.
- Days already in the file are never changed; days before today are dropped; the file runs from today through 365 days ahead (365 entries).
- No article title appears twice in the file.
- The route is stored scrambled exactly like the race link's `w=` (`hideRoute` in src/race.js).
- Box title format: `Today's race · Wednesday · Medium`; button text `Play today's race`.
- No pair for today, or the file fails to load → box hidden, screen as today.
- Race logic stays out of museum.js, geometry.js, textures.js.
- Commits: separate `-m` flags, last one `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- The file ran out (no entry for today) → box hidden, no error (Task 3 test).
- A damaged `w` in an entry → race still plays, with an empty route (Task 1 test).
- 23:30 local time → that local day's pair, not the UTC day's (Task 1 test).
- Running `npm run daily` twice → existing days byte-for-byte unchanged (Task 2 test).
- `daily.json` missing (404) or slow → setup appears anyway, no box (Task 1 test).

---

### Task 1: Daily helpers

**Files:**
- Create: `src/daily.js`
- Modify: `src/race.js` (export `hideRoute`, `showRoute`)
- Test: `test/daily.test.js`

**Interfaces:**
- Produces:
  - `dayKey(date: Date) -> 'YYYY-MM-DD'` (local date)
  - `levelFor(date: Date) -> 'easy'|'medium'|'hard'|'extreme'`
  - `dailyEntry(race) -> {start, goal, trips, routes, level, w}` (`w = hideRoute(race.route)`)
  - `todaysRace(file, date) -> race | null`; race = `{start, goal, trips, routes, level, route: string[], day: 'Wednesday'}`; route from `showRoute(w)`, `[]` if damaged or missing
  - `loadDaily(fetchFn, wait = 3000) -> Promise<file | null>`; fetches `./daily.json` with `{cache: 'no-store'}`
  - file shape: `{ days: { 'YYYY-MM-DD': entry } }`

- [ ] **Step 1: Write the failing tests** in `test/daily.test.js`:

```js
test('dayKey uses the local date', () => {
  assert.equal(dayKey(new Date(2026, 11, 9, 23, 30)), '2026-12-09');
  assert.equal(dayKey(new Date(2027, 0, 3, 0, 5)), '2027-01-03');
});
test('levelFor follows the week', () => {
  // 2026-12-07 is a Monday
  const lv = [7, 8, 9, 10, 11, 12, 13].map((d) => levelFor(new Date(2026, 11, d)));
  assert.deepEqual(lv, ['easy', 'easy', 'medium', 'medium', 'hard', 'hard', 'extreme']);
});
test('todaysRace round-trips through dailyEntry', () => {
  const race = { start: 'Café', goal: 'Dog', trips: 2, routes: 40, level: 'medium', route: ['Café', 'Milk', 'Dog'] };
  const file = { days: { '2026-12-09': dailyEntry(race) } };
  assert.deepEqual(todaysRace(file, new Date(2026, 11, 9, 8)), { ...race, day: 'Wednesday' });
  assert.ok(!JSON.stringify(file).includes('Milk')); // scrambled
});
test('todaysRace: no entry, no file → null', () => {
  assert.equal(todaysRace({ days: {} }, new Date(2026, 11, 9)), null);
  assert.equal(todaysRace(null, new Date(2026, 11, 9)), null);
});
test('todaysRace: damaged w → empty route', () => {
  const file = { days: { '2026-12-09': { start: 'A', goal: 'B', trips: 2, routes: 3, level: 'medium', w: '%%%' } } };
  assert.deepEqual(todaysRace(file, new Date(2026, 11, 9)).route, []);
});
test('loadDaily: ok, 404, throw, too slow', async () => {
  const file = { days: {} };
  assert.deepEqual(await loadDaily(async () => ({ ok: true, json: async () => file })), file);
  assert.equal(await loadDaily(async () => ({ ok: false })), null);
  assert.equal(await loadDaily(async () => { throw new Error('x'); }), null);
  assert.equal(await loadDaily(() => new Promise(() => {}), 10), null);
});
```

- [ ] **Step 2: Run** `node --test test/daily.test.js` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/daily.js` and export `hideRoute`/`showRoute` from `src/race.js`. Weekday names in English (`'Sunday'…'Saturday'`), indexed by `getDay()`.
- [ ] **Step 4: Run** `node --test test/daily.test.js` then `npm test` — Expected: all PASS.
- [ ] **Step 5: Commit** `git add src/daily.js src/race.js test/daily.test.js`, message "Daily race: helpers for today's pair".

### Task 2: The pair maker (`npm run daily`)

**Files:**
- Create: `tools/daily/make.js` (pure functions + command-line part, same `import.meta.url` pattern as `tools/race-server/server.js`)
- Modify: `package.json` (script `"daily": "node --max-old-space-size=8000 tools/daily/make.js"`)
- Create (by running it): `public/daily.json`
- Test: `test/daily-make.test.js`

**Interfaces:**
- Consumes: `dayKey`, `levelFor`, `dailyEntry` (Task 1); `pickRandom(graph, {level}, rate)` from tools/race-server/random.js
- Produces:
  - `fillDays(file | null, today: Date, pick: (level, used: Set<string>) => entry, days = 365) -> file` — keeps entries with key ≥ dayKey(today) unchanged, drops older, adds every missing day in order; `used` holds every start and goal already in the file and is updated after each pick. Keys in date order.
  - `pickDaily(graph, level, used, { rate, budgetMs = 20000 }) -> entry` — repeats `pickRandom` until `exact` and neither title is in `used`; throws `No ${level} pair found` past the budget. Pass `pickRandom` its 4th argument (`budgetMs`) as the time left, at most 2000, or a never-matching level overruns the budget by 2 s per call. Titles from `graph.titles`, route ids → titles, then `dailyEntry`.

- [ ] **Step 1: Write the failing tests:**

```js
const fake = (level, used) => { const n = used.size; return { start: `S${n}`, goal: `G${n}`, trips: 2, routes: 5, level, w: '' }; };
test('fillDays: empty file → a year from today', () => {
  const f = fillDays(null, new Date(2026, 11, 7), fake);
  const keys = Object.keys(f.days);
  assert.equal(keys.length, 365);
  assert.equal(keys[0], '2026-12-07');
  assert.equal(keys.at(-1), '2027-12-06');
  assert.equal(f.days['2026-12-13'].level, 'extreme');
});
test('fillDays: keeps future days, drops past ones', () => {
  const old = { start: 'Keep', goal: 'Me', trips: 3, routes: 9, level: 'medium', w: 'x' };
  const f = fillDays({ days: { '2026-12-01': fake('easy', new Set()), '2026-12-09': old } }, new Date(2026, 11, 7), fake);
  assert.equal(f.days['2026-12-01'], undefined);
  assert.deepEqual(f.days['2026-12-09'], old);
});
test('fillDays: used titles include kept days and grow', () => {
  const seen = [];
  const f = fillDays({ days: { '2026-12-08': { start: 'Keep', goal: 'Me', trips: 2, routes: 5, level: 'easy', w: '' } } },
    new Date(2026, 11, 7), (level, used) => { seen.push(new Set(used)); return fake(level, used); }, 3);
  assert.ok(seen[0].has('Keep') && seen[0].has('Me'));
  assert.ok(seen[1].has('S2')); // the first pick counted
  assert.equal(Object.keys(f.days).length, 3);
});
test('pickDaily skips used titles and wrong levels', () => {
  const graph = { vital: [0, 1, 2], titles: ['A', 'B', 'C'] };
  const rate = (g, s, t) => ({ connected: true, trips: 2, routes: 50, route: [s, t] });
  const e = pickDaily(graph, 'easy', new Set(['A']), { rate });
  assert.ok(!['A'].includes(e.start) && !['A'].includes(e.goal));
  assert.equal(e.level, 'easy');
  assert.throws(() => pickDaily(graph, 'extreme', new Set(), { rate, budgetMs: 50 }), /No extreme pair found/);
});
```

- [ ] **Step 2: Run** `node --test test/daily-make.test.js` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `tools/daily/make.js`. Command-line part: load the map (`loadGraph(MAP_DIR)`, error message like the server's), read `public/daily.json` if present, `fillDays` with `pickDaily`, write it (2-space JSON, trailing newline), print how many days were added and `Pairs run to <last key>. Run npm run daily again before then.`
- [ ] **Step 4: Run** `node --test test/daily-make.test.js` then `npm test` — Expected: PASS.
- [ ] **Step 5: Run** `npm run daily` (run in background; loading the map takes a while). Expected: 365 days written, last date ~2027-12-06. Spot-check: `node -e` counts keys, distinct titles = 730, levels match weekdays. Run it again: Expected `0 days added` and `git diff --stat public/daily.json` empty.
- [ ] **Step 6: Commit** `tools/daily/make.js package.json test/daily-make.test.js public/daily.json`, message "Daily race: npm run daily picks a year of pairs".

### Task 3: The box on the setup screen

**Files:**
- Modify: `index.html` (box first inside `#setup`), `src/setup.js` (`showSetup({ race, info, daily, onStart })`), `src/style.css`, `src/main.js` (start-up)
- Test: `test/setup-friends.test.js`

**Interfaces:**
- Consumes: `todaysRace`, `loadDaily` (Task 1). `daily` passed to `showSetup` is the race from `todaysRace` or `null`.
- Markup: `<div id="daily" class="hidden"><div class="daily-title"></div><div class="daily-pair"></div><button type="button" id="play-daily">Play today's race</button></div>`

- [ ] **Step 1: Write the failing tests** (friends' view; the box code runs before the friends/host split, so it covers both):

```js
const daily = { start: 'Octopus', goal: 'Great Wall of China', trips: 3, routes: 40, level: 'medium', route: [], day: 'Wednesday' };
test('the daily box shows today\'s pair and plays it', () => {
  let started = null;
  showSetup({ race: null, info: null, daily, onStart: (r) => (started = r) });
  const box = document.getElementById('daily');
  assert.equal(box.classList.contains('hidden'), false);
  assert.equal(box.querySelector('.daily-title').textContent, "Today's race · Wednesday · Medium");
  assert.equal(box.querySelector('.daily-pair').textContent, 'Octopus → Great Wall of China');
  document.getElementById('play-daily').click();
  assert.equal(started, daily);
  assert.equal(document.getElementById('setup-note').textContent, "Making your own race needs the host's PC.");
});
test('no pair for today: no box, the old note', () => {
  showSetup({ race: null, info: null, daily: null, onStart: () => {} });
  assert.equal(document.getElementById('daily').classList.contains('hidden'), true);
  assert.match(document.getElementById('setup-note').textContent, /Ask the host for a race link/);
});
```

(linkedom reuses one document across tests and `showSetup` adds listeners each call: re-parse or reset `#daily` between these tests if the second one is affected, and ledger it.)

- [ ] **Step 2: Run** `node --test test/setup-friends.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement.** Use `setup.js`'s `LEVEL_NAMES` for the level. In `main.js` start-up, replace `findServer().then(...)` with `Promise.all([findServer(), loadDaily((...a) => fetch(...a))])` and pass `daily: todaysRace(file, new Date())`; Play calls the same `startRace`. Style: the 2D screens' dark brown and gold, like `#setup`'s panels.
- [ ] **Step 4: Run** `npm test` — Expected: all PASS.
- [ ] **Step 5: Browser check** on the dev server (5173): setup shows the box with today's weekday and level; Play starts the race and the address bar holds its race link; refresh keeps the race. On 8787 after `npx vite build`, same. Simulate no file (temporarily point `loadDaily` at a bad path via devtools or rename) → no box. Screenshot.
- [ ] **Step 6: Commit** `index.html src/setup.js src/style.css src/main.js test/setup-friends.test.js`, message "Daily race: today's pair on the setup screen".

### Task 4: Docs

- [ ] Add "Daily race ✓" to the M6 list in `docs/DESIGN.md`, with one line on `npm run daily` (run about once a year, then push).
- [ ] Commit `docs/DESIGN.md`, message "Design doc: daily race done".

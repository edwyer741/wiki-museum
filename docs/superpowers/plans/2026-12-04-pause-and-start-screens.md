# Pause, Start and Win Screens Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the pause, start and win screens: bigger text, the HUD kept on while paused, the route tracker at the top with a trip count, a bigger timer, CLICK TO RESUME, the credit on the bottom edge, a muted-by-default sound box, trips as a win-screen stat, and a working "Back to race setup" that asks first.

**Architecture:** The logic that can be tested moves into four small modules: a saver that stops saving once you leave, the sound settings, the pause-screen wording, and the sound box and leave box wiring. Tests load them with linkedom on `index.html`, like the existing reader tests. `main.js` only wires them together. Layout and sizes go in `index.html` and `style.css`, checked in the browser.

**Tech Stack:** Vanilla JS (ES modules), Vite, Three.js, `node --test`, linkedom.

**Spec:** `docs/superpowers/specs/2026-12-04-pause-and-start-screens-design.md`

## Global Constraints

- Race logic stays out of `museum.js`, `geometry.js` and `textures.js`.
- **Always muted when the game opens** (every load, every refresh). The two volumes are remembered between visits; mute never is.
- Volume stops: 0, 20, 40, 60, 80, 100. Defaults on a first visit: SFX 60, Music 40.
- Leave box copy: title "Leave this race?"; line "Your time and route will be lost." (clock started) or "You haven't started yet." (clock not started); buttons "Leave race" and "Keep racing".
- Mute button copy: "🔇 Sound off" while muted, "🔊 Sound on" while not.
- Tracker heading in a race: "Your route · N trips" ("1 trip" for one). Outside a race: "Your path", no count.
- Timer: Courier, about 26px, text "Time m:ss".
- Nothing may go in the top-right corner (kept for Milestone 7).
- Look: the existing dark brown (#1a1018 / rgba(10,6,14,…)), gold (#c89040, #f0d080) and cream (#e8dcc0, #fff4d8). Courier for labels and the timer, Arial for article names.
- Must not overlap at 1280×720. Designed at 1920×1080.
- Commits: separate `-m` flags, last one `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Work on `main` (the user's standing choice). Never push.
- Edits: use `.cjs` scripts in the scratchpad (or the Edit tool) and keep CRLF line endings where a file has them.

## Review Focus

1. **A click on the sound box or the leave box** must not lock the mouse and drop you into the game. `#start-screen` has a click-to-lock handler. Covered by the stopPropagation tests in Task 4.
2. **A broken saved volume value** (text, 37, -5, a non-JSON string) must give a working slider on a stop. Covered in Task 2.
3. **The page-close save after "Leave race" or "New race"** must not bring the race back. Covered in Task 1, plus a browser check in Task 5.
4. **Esc while the leave box is open** keeps racing, and doesn't also do anything else. Covered in Task 4.
5. **A very long article name in the HUD while paused** must push the tracker below the HUD, not under it. Browser check in Task 6.

---

### Task 1: A saver that stops once you leave (the "Back to race setup" bug)

**Files:**
- Create: `src/saver.js`
- Modify: `src/main.js` (`save`, the `pagehide` listener, the `leaveRace` click handler, the `new-race` click handler)
- Test: `test/saver.test.js`

**Interfaces:**
- Produces: `createSaver(storage, snapshot) → { save(), leave() }`.
  - `snapshot()` returns the state object to save, or `null` to skip this save.
  - `save()` writes `saveState(storage, snapshot())` unless `leave()` has been called or the snapshot is `null`.
  - `leave()` clears the save (`clearState(storage)`) and makes every later `save()` do nothing.

- [ ] **Step 1: Write the failing tests** in `test/saver.test.js`. Use a fake storage (a `Map` behind `getItem`/`setItem`/`removeItem`) and `loadState` from `src/race.js`:
  - `save writes the snapshot`: after `save()`, `loadState(storage)` deep-equals `{ run: 1 }`.
  - `a null snapshot skips the save`: `loadState` stays `null`.
  - `leave clears the save`: save, then `leave()`; `loadState` is `null`.
  - `no save after leaving (the page-close save)`: save, `leave()`, `save()` again; `loadState` is still `null`.
- [ ] **Step 2: Run** `node --test test/saver.test.js`. Expected: FAIL (cannot find module `../src/saver.js`).
- [ ] **Step 3: Implement `createSaver`** in `src/saver.js`, using `saveState` and `clearState` from `./race.js`.
- [ ] **Step 4: Run** `node --test test/saver.test.js`. Expected: 4 pass.
- [ ] **Step 5: Wire it into `main.js`.**
  - `const saver = createSaver(sessionStorage, snapshot)`, where `snapshot()` builds today's state object (run, explore, path, spot).
  - Keep `function save(force = false)` as the call site everyone uses: it keeps today's guard (`if (!museum || (traveling && !force)) return;`) and then calls `saver.save()`.
  - The `leaveRace` handler and the `new-race` handler call `saver.leave()` instead of `clearState(sessionStorage)`, then reload or navigate as today.
  - Any other `clearState(sessionStorage)` calls stay as they are. They aren't followed by a reload that the page-close save could undo.
- [ ] **Step 6: Run** `npm test`. Expected: all pass (79 before, plus 4).
- [ ] **Step 7: Commit.**
  ```bash
  git add src/saver.js src/main.js test/saver.test.js
  git commit -m "fix: leaving a race no longer brings it back" -m "The page-close save ran after the save was cleared and wrote the run back. A saver now stops once you leave (Back to race setup, New race)." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

### Task 2: Sound settings (muted at open, remembered volumes)

**Files:**
- Create: `src/sound-settings.js`
- Test: `test/sound-settings.test.js`

**Interfaces:**
- Produces: `createSoundSettings(storage) → settings` with:
  - `settings.muted`: boolean, always `true` right after creation.
  - `settings.sfx` and `settings.music`: numbers on a stop.
  - `settings.setMuted(bool)`.
  - `settings.setVolume('sfx' | 'music', value)`: snaps to the nearest stop, clamped to 0–100. It sets `muted = false` and saves.
  - `settings.onChange(fn)`: `fn(settings)` runs after every change.
  - `snapVolume(value) → number` is also exported.
  - Storage key: `'wikiMuseum.sound'`, holding JSON `{ "sfx": 60, "music": 40 }`. Mute is never stored.

- [ ] **Step 1: Write the failing tests** (fake `Map` storage as in Task 1):
  - `opens muted with default volumes`: empty storage → `muted === true`, `sfx === 60`, `music === 40`.
  - `opens muted even after being unmuted`: create, `setMuted(false)`, create again from the same storage → `muted === true`.
  - `remembers volumes`: `setVolume('sfx', 80)`, `setVolume('music', 0)`, create again → `sfx === 80`, `music === 0`.
  - `snaps to stops`: `snapVolume(37) === 40`, `snapVolume(-5) === 0`, `snapVolume(130) === 100`, `snapVolume('60') === 60`.
  - `moving a volume unmutes`: create (muted), `setVolume('music', 20)` → `muted === false`.
  - `broken saved values fall back`: storage `'wikiMuseum.sound'` set to `'not json'` → defaults; set to `'{"sfx":"loud","music":37}'` → `sfx === 60`, `music === 40`.
  - `onChange fires`: count calls across `setMuted(false)` and `setVolume('sfx', 20)` → 2.
- [ ] **Step 2: Run** `node --test test/sound-settings.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/sound-settings.js`. A saved value is used only if it's a finite number. Snap it, so a saved 37 loads as 40. Wrap storage in try/catch, as `race.js` does.
- [ ] **Step 4: Run** `node --test test/sound-settings.test.js`. Expected: 7 pass.
- [ ] **Step 5: Commit** (`feat: sound settings, always muted at open`).

### Task 3: Pause-screen wording

**Files:**
- Create: `src/screens.js`
- Test: `test/screens.test.js`

**Interfaces:**
- Produces:
  - `tripsText(n) → string`: `'1 trip'` or `'N trips'`.
  - `routeHeading(run) → string`: in an unfinished race, `'Your route · ' + tripsText(run.trips.length)`; otherwise `'Your path'`.
  - `enterLabel(run) → string`: `'CLICK TO RESUME'` when `run && !run.finished && run.startedAt != null`; else `'CLICK TO ENTER'`.
  - `leavePrompt(run) → null | { title, line }`: `null` when there's no run. Otherwise `{ title: 'Leave this race?', line }`, where `line` is `"You haven't started yet."` when `run.startedAt == null` and `'Your time and route will be lost.'` when it isn't.

- [ ] **Step 1: Write the failing tests:** one per function with the exact strings above, including `tripsText(0) === '0 trips'`, `tripsText(1) === '1 trip'`, `routeHeading(null) === 'Your path'`, `enterLabel` for no run, a run not started (`startedAt: null`), a started run, and a finished run (`'CLICK TO ENTER'`), and `leavePrompt` for all three cases.
- [ ] **Step 2: Run** `node --test test/screens.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `src/screens.js`.
- [ ] **Step 4: Run** `node --test test/screens.test.js`. Expected: all pass.
- [ ] **Step 5: Commit** (`feat: pause screen wording (trips, resume, leave prompt)`).

### Task 4: Markup, the sound box and the leave box

**Files:**
- Modify: `index.html`
- Create: `src/panels.js`
- Test: `test/panels.test.js`

**Interfaces:**
- Consumes: `createSoundSettings` (Task 2), `leavePrompt` (Task 3).
- Produces:
  - `bindSoundBox(root, settings)`: wires `#sound-box` to the settings and back. It returns nothing.
  - `openLeaveBox(prompt, { onLeave })`: fills and shows `#leave-box` and focuses "Keep racing". "Leave race" calls `onLeave()`. "Keep racing" or Esc hides the box.
  - Both stop clicks inside their boxes from reaching `#start-screen`.
- Markup added to `index.html`:
  - Inside `#start-screen`: `<div id="sound-box">` with `<button id="mute">`, and two `<input type="range" min="0" max="100" step="20">` with ids `sfx-volume` and `music-volume`. Each slider has a label ("SFX", "Music") and a `<span class="pct">` after it. Also a `<datalist id="volume-stops">` with the six stops, referenced by both sliders (for the tick marks).
  - Inside `#start-screen`: `<div id="leave-box" class="hidden" role="dialog" aria-modal="true">` with `.leave-title`, `.leave-line`, `<button id="leave-confirm">Leave race</button>` and `<button id="leave-cancel">Keep racing</button>`.
  - Inside `#win`: a `<p class="credit">` matching the start screen's credit. In `.win-box`, replace `.win-time` and `.win-trips` with `<div class="win-stats">`, holding two `.win-stat` blocks (`.win-time` and `.win-trip-count`, each with a `.win-stat-label` of "time" and "trips"), plus a `<p class="win-shortest-count">`.

- [ ] **Step 1: Write the failing tests** in `test/panels.test.js` (linkedom on `index.html`, fake storage):
  - `opens showing muted`: after `bindSoundBox(document, createSoundSettings(store))`, `#mute` text is `'🔇 Sound off'`, `#sfx-volume` value is `'60'`, its `.pct` text is `'60%'`, and `#sound-box` has class `muted`.
  - `mute button toggles`: click `#mute` → text `'🔊 Sound on'`, no `muted` class, and `settings.muted === false`.
  - `slider input sets the volume and unmutes`: set `#music-volume` value `'80'`, dispatch `input` → `settings.music === 80`, `settings.muted === false`, `.pct` reads `'80%'`.
  - `clicks in the sound box don't reach the pause screen`: add a click listener on `#start-screen` that counts; click `#mute` → count stays 0.
  - `leave box shows the prompt`: `openLeaveBox({ title: 'Leave this race?', line: 'Your time and route will be lost.' }, { onLeave })` → box visible, `.leave-line` text matches.
  - `keep racing closes without leaving`: click `#leave-cancel` → box hidden, `onLeave` not called.
  - `Esc keeps racing`: dispatch a `keydown` with `key: 'Escape'` on `document` → box hidden, `onLeave` not called.
  - `leave race leaves`: click `#leave-confirm` → `onLeave` called once.
  - `clicks in the leave box don't reach the pause screen`: same counter method → 0.
- [ ] **Step 2: Run** `node --test test/panels.test.js`. Expected: FAIL (module not found or missing elements).
- [ ] **Step 3: Add the markup** to `index.html` and **implement** `src/panels.js`. The Esc listener only acts while the box is open, and is removed or ignored once it closes.
- [ ] **Step 4: Run** `npm test`. Expected: all pass. Existing DOM tests still load `index.html`.
- [ ] **Step 5: Commit** (`feat: sound box and leave box`).

### Task 5: Wire the screens into main.js

**Files:**
- Modify: `src/main.js`

**Interfaces:**
- Consumes: Tasks 1–4.

- [ ] **Step 1: Sound.** At startup: `const soundSettings = createSoundSettings(localStorage); bindSoundBox(document, soundSettings);`. Expose `soundSettings` on `window.debug` (in DEV only) for project 3 and for browser checks.
- [ ] **Step 2: Leave flow.** The `leaveRace` click calls `leavePrompt(run)`.
  - If it returns `null`, leave right away as today: `saver.leave()`, then go to `location.pathname`.
  - Otherwise call `openLeaveBox(prompt, { onLeave: () => { saver.leave(); location.reload(); } })`.
- [ ] **Step 3: Pause content** in `showPath()`:
  - The tracker heading comes from `routeHeading(run)`.
  - `raceStatus` text is `` `Time ${formatTime(elapsed(run, Date.now()))}` `` (no goal; the goal is in the HUD).
  - `enterText.textContent = enterLabel(run)`.
  - While the pause screen is open in an unfinished, started race, refresh `raceStatus` about once a second. The existing 1 s interval is fine.
- [ ] **Step 4: `#status`.** Hide it once a museum has loaded. Show it again for "Loading…" and for errors, in `start`, `restore`, and the error paths.
- [ ] **Step 5: Win screen.**
  - `.win-time` keeps the formatted time.
  - `.win-trip-count` gets `run.trips.length`.
  - `.win-shortest-count` reads `` `Shortest possible: ${tripsText(best)}` `` when `best != null`, and is hidden otherwise.
- [ ] **Step 6: Run** `npm test` and `npx vite build`. Expected: all pass, and the build succeeds.
- [ ] **Step 7: Browser check** (dev preview "wiki-museum").
  - Start a race and take a door.
  - Pause: the heading says "Your route · 1 trip", the button reads CLICK TO RESUME, and the timer counts.
  - Click "Back to race setup": the box appears. Esc closes it.
  - Click it again and choose Leave race: after the reload, the setup shows with the race filled in, not the museum.
  - Reload the page: the sound box shows Sound off.
- [ ] **Step 8: Commit** (`feat: wire the new pause, start and win screens`).

### Task 6: Layout and sizes

**Files:**
- Modify: `src/style.css`, `src/main.js` (tracker placement only)

- [ ] **Step 1: CSS.**
  - `#hud` gets a `z-index` above `#start-screen`, so it shows undimmed while paused. It must stay below `#win`, `#reader` and `#transition`.
  - `#path` becomes `position: fixed`, at the top and horizontally centered in the space right of the HUD, with `max-width: 640px`.
  - `.credit` is fixed at the bottom-center of `#start-screen` and `#win`.
  - `#sound-box` is fixed at the bottom-right, about 18–20px text, with styled range inputs (thin gold line, round handle, greyed when `.muted`).
  - `#leave-box` is centered over a dim backdrop, with the dark box, gold border and highlighted "Keep racing".
  - `.win-stats` puts the two stats side by side at about 40px with small uppercase labels.
  - `#race-status` is 26px Courier.
  - Pause and start screen text, buttons and fields go to about 1.3× their current size. The `h1` grows about 10%.
- [ ] **Step 2: Tracker placement.** On pause open and on resize, measure `#hud`'s right edge. If the tracker's box would start left of it plus a 16px gap, set the tracker's top to just below the HUD. Give the centered column enough top padding to stay clear of the tracker either way.
- [ ] **Step 3: Browser checks** at 1920×1080 and 1280×720:
  - in a race, paused (screenshot);
  - the start screen (screenshot);
  - the win screen (screenshot);
  - an article with a long title, for example `debug.travel({ title: 'List of Byzantine emperors' })` while paused: the tracker sits below the HUD with no overlap;
  - nothing in the top-right corner;
  - the sound box and the credit don't overlap.
- [ ] **Step 4: Run** `npm test` and `npx vite build`. Expected: all pass, and the build succeeds.
- [ ] **Step 5: DESIGN.md.** Tick the redesign in the Milestone 6 project list, with a pointer to the spec.
- [ ] **Step 6: Commit** (`style: pause, start and win screen layout and sizes`).

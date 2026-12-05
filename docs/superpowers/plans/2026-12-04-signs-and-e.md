# Section Signs and E Everywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** All section signs share one dark-and-gold style; the 3D signs show only names, aiming at them adds the counts, and E shows everything; pressing E on back doors and portals gives context like doors do; the six small race fixes land.

**Architecture:** A new pure module `src/signs.js` turns a wing's aisles into sign text (count line, subsection rows). `src/museum.js` draws the signs with it and puts the same text in each sign's `userData.read`; `src/reader.js` shows it. Back doors carry the sentence you came in by, kept in `main.js`'s trail.

**Tech Stack:** Vite, Three.js, Node's built-in test runner (`npm test`), linkedom for DOM tests.

**Spec:** `docs/superpowers/specs/2026-12-04-signs-and-e-design.md`

## Global Constraints

- Style A colours: background `#2a1a10`, border `#c89040`, title `#f0d080`, counts and rows `#e0c890`. Cream (`#ece2c8`) stays for paragraph panels only.
- Count wording: `1 room` / `N rooms`; `1 subsection` / `N subsections`; joined with ` · ` (space, middle dot, space).
- E never reveals where a door leads or previews another article.
- Race logic stays out of `museum.js`; sign work in `museum.js` is expected.
- Sign sizes stay as they are: rotunda sign 5.2 × 2 m, board 2.4 m wide, subsection sign 4.4 × 1.1 m.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; nothing is pushed.

## Review Focus

1. **Wings with more than 7 subsections:** the board shortens to "… and N more", but E lists every subsection. (Task 1 test.)
2. **A wing whose only subsection has the wing's own name:** sign and E say just "N rooms", not "1 subsection · N rooms". (Task 1 test.)
3. **"(cont.)" aisles:** the board and rotunda count each subsection once (merged total); a continuation's own sign says "N more rooms". (Task 1 test.)
4. **Back door after a refresh, after several back-and-forth trips, and from an old save without the sentence:** right sentence, or a plain fallback, never a crash. (Task 3 test for the fallback; Task 4 browser check for the trail.)
5. **Long section and subsection names in the aiming box:** kicker, title and count line stay on screen without overlapping. (Task 3 browser check with the longest section name in a real article.)

---

### Task 1: Sign text from aisles

**Files:**
- Create: `src/signs.js`
- Test: `test/signs.test.js`

**Interfaces:**
- Produces:
  - `roomsText(n: number) → string` — `'1 room'` / `'3 rooms'`.
  - `sectionSummary(aisles: {name: string, rooms: any[]}[], sectionTitle: string) → { countLine: string, rows: string[] }` — `rows` are `'Name · N rooms'`, one per subsection in order, `(cont.)` aisles merged into their subsection. `countLine` is `'N subsections · M rooms'` (`'1 subsection · M rooms'` when one subsection with another name), or just `roomsText(M)` when the only subsection has `sectionTitle` as its name (then `rows` is `[]`).
  - `aisleCountLine(aisle) → string` — `roomsText(n)`, or `'N more rooms'` / `'1 more room'` for a name ending in ` (cont.)`.

- [ ] **Step 1: Write the failing tests** in `test/signs.test.js`:

```js
const a = (name, n) => ({ name, rooms: Array(n).fill({}) });
test('rooms text', () => { assert.equal(roomsText(1), '1 room'); assert.equal(roomsText(3), '3 rooms'); });
test('summary lists subsections with merged continuations', () => {
  assert.deepEqual(sectionSummary([a('Cultivation', 3), a('Harvesting', 2), a('Harvesting (cont.)', 2), a('Pests', 1)], 'Cultivation and harvesting'),
    { countLine: '3 subsections · 8 rooms', rows: ['Cultivation · 3 rooms', 'Harvesting · 4 rooms', 'Pests · 1 room'] });
});
test('a wing that is one subsection with its own name just gives its size', () => {
  assert.deepEqual(sectionSummary([a('History', 4), a('History (cont.)', 3)], 'History'), { countLine: '7 rooms', rows: [] });
});
test('one subsection with another name', () => {
  assert.deepEqual(sectionSummary([a('Origins', 2)], 'History'), { countLine: '1 subsection · 2 rooms', rows: ['Origins · 2 rooms'] });
});
test('many subsections are all listed (the board shortens, E does not)', () => {
  const rows = sectionSummary(Array.from({ length: 10 }, (_, i) => a(`S${i}`, 1)), 'X').rows;
  assert.equal(rows.length, 10);
});
test('continuation signs count what is ahead', () => {
  assert.equal(aisleCountLine(a('Harvesting', 2)), '2 rooms');
  assert.equal(aisleCountLine(a('Harvesting (cont.)', 1)), '1 more room');
  assert.equal(aisleCountLine(a('Harvesting (cont.)', 3)), '3 more rooms');
});
```

- [ ] **Step 2:** Run `node --test test/signs.test.js`. Expected: FAIL (cannot find module `../src/signs.js`).
- [ ] **Step 3:** Implement `src/signs.js` (no imports; plain functions).
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit: "Signs: section summary text (counts and subsection rows)".

### Task 2: Style A signs in the museum

The 3D signs keep showing only names (rotunda: "4. Cultivation and harvesting"; subsection: "Harvesting"), drawn as today. Only the wing board changes look. The counts go into each sign's `read` info for the aiming box and E (Task 3).

**Files:**
- Modify: `src/labels.js` (`drawDirectory`)
- Modify: `src/museum.js` (rotunda sign ~1460, `buildHallway` board ~1366, the three aisle-sign sites ~699/866/967, `addPortal` ~1083)

**Interfaces:**
- Consumes: Task 1's `sectionSummary`, `aisleCountLine`, `roomsText`.
- Produces (read by Task 3):
  - Every section sign's `userData.read` is `{ kind: 'sign', kicker: string, title: string, hover: string, lines: string[] }`:
    - rotunda sign and board: `kicker: 'Wing N'`, `title: section.title`, `hover: countLine`, `lines: [countLine, ...rows]`;
    - aisle sign: `kicker: 'N. Section title'`, `title: aisle.name`, `hover: aisleCountLine(aisle)`, `lines: [aisleCountLine(aisle)]`.
  - Portal `userData.read`: `{ kind: 'portal', title: 'Rotunda', section: 'N. Section title' }`.
- `drawDirectory(layout)` draws in style A colours (title `#f0d080`, rows `#e0c890`, background `#2a1a10`, border `#c89040`). `drawSign` and the rotunda and aisle sign text are unchanged.

- [ ] **Step 1:** Compute each wing's aisles once and share them between its rotunda sign and its wing build. (`planAisles` hangs pictures as a side effect: calling it twice per wing would hang them twice.)
- [ ] **Step 2:** Change the drawing in `labels.js` and the sign/portal sites in `museum.js` per the Interfaces. The board keeps its `DIRECTORY_ROWS` shortening; its `read.lines` carries the full list.
- [ ] **Step 3:** Run `npm test` and `npx vite build`. Expected: all pass, build succeeds.
- [ ] **Step 4:** Browser check (dev server, `?article=Tea`): the board matches the mockup's style A and its text is readable; the rotunda and subsection signs still show only their names; each sign's `read` info has the right counts. Take before/after screenshots of the board for the user.
- [ ] **Step 5:** Commit: "Signs: dark-and-gold wing board; counts for aiming and E".

Canvas drawing can't run under Node's test runner (no canvas); the browser check is this task's verification. Ledger that as a ruling.

### Task 3: E windows for signs, back doors and portals

**Files:**
- Modify: `src/reader.js` (`showTarget`, `open`)
- Test: `test/reader.test.js`

**Interfaces:**
- Consumes: Task 2's sign and portal `read` shapes; Task 4's back-door shape `{ kind: 'door', back: true, title, here: string, block?: Block }` (`here` = the current article, the link to highlight).
- Produces: E window content:
  - sign, aiming box: kicker `info.kicker`, title `info.title`, action `info.hover`, plus `' · [E] see the list'` when `info.lines.length > 1`.
  - sign, E window: kicker `info.kicker`, heading `info.title`, one `<p>` per line in `info.lines`.
  - back door: kicker `'Back door'`, heading `info.title`; if `info.block`, the paragraph with links, `info.here` highlighted as `link current`; otherwise one line `'Walk through to go back to <title>.'`; target action `'[E] see where you came in'`.
  - portal: kicker `'Portal'`, heading `'Back to the rotunda'`, line `"You'll come out in front of the <section> doorway."`; target action `'[E] see where this leads'`.

- [ ] **Step 1: Write the failing tests** in `test/reader.test.js`. Load `index.html` with linkedom's `parseHTML`, set `globalThis.document`, construct `new Reader(camera, { locked: true })` with a stub camera, call `reader.open(info)`, and read `#reader`:

```js
test('sign E shows the counts and every subsection', () => {
  reader.open({ kind: 'sign', kicker: 'Wing 4', title: 'Cultivation and harvesting', lines: ['3 subsections · 6 rooms', 'Cultivation · 3 rooms', 'Harvesting · 2 rooms', 'Pests · 1 room'] });
  assert.equal(text('.reader-kicker'), 'Wing 4');
  assert.deepEqual(paragraphs(), ['3 subsections · 6 rooms', 'Cultivation · 3 rooms', 'Harvesting · 2 rooms', 'Pests · 1 room']);
});
test('aiming at a rotunda sign shows the counts and offers the list', () => {
  reader.showTarget({ kind: 'sign', kicker: 'Wing 4', title: 'Cultivation and harvesting', hover: '3 subsections · 6 rooms', lines: ['3 subsections · 6 rooms', 'Cultivation · 3 rooms'] });
  assert.equal(text('.target-action'), '3 subsections · 6 rooms · [E] see the list');
});
test('aiming at a subsection sign shows its section and rooms', () => {
  reader.showTarget({ kind: 'sign', kicker: '4. Cultivation and harvesting', title: 'Harvesting', hover: '2 rooms', lines: ['2 rooms'] });
  assert.equal(text('.target-kicker'), '4. Cultivation and harvesting');
  assert.equal(text('.target-action'), '2 rooms');
});
test('back door E shows the sentence you came in by, this article highlighted', () => {
  reader.open({ kind: 'door', back: true, title: 'Tea', here: 'Sri Lanka', block: { segments: [{ text: 'Grown in ' }, { text: 'Sri Lanka', link: 'Sri Lanka' }, { text: '.' }] } });
  assert.equal(text('.reader-kicker'), 'Back door');
  assert.equal(document.querySelector('.reader-body .link.current').textContent, 'Sri Lanka');
});
test('back door from an old save without the sentence', () => {
  reader.open({ kind: 'door', back: true, title: 'Tea', here: 'Sri Lanka' });
  assert.deepEqual(paragraphs(), ['Walk through to go back to Tea.']);
});
test('portal E says where you come out', () => {
  reader.open({ kind: 'portal', title: 'Rotunda', section: '4. Cultivation and harvesting' });
  assert.deepEqual(paragraphs(), ["You'll come out in front of the 4. Cultivation and harvesting doorway."]);
});
test('a door still shows its own sentence with its target highlighted', () => {
  reader.open({ kind: 'door', title: 'Sri Lanka', section: 'History', block: { segments: [{ text: 'Grown in ' }, { text: 'Sri Lanka', link: 'Sri Lanka' }] } });
  assert.equal(document.querySelector('.reader-body .link.current').textContent, 'Sri Lanka');
});
```

- [ ] **Step 2:** Run `node --test test/reader.test.js`. Expected: the sign, back-door and portal tests FAIL; the door test passes.
- [ ] **Step 2b:** After Step 4, browser check the aiming box on a rotunda sign, the board and a subsection sign, including the longest section name you can find (over 40 characters): nothing overlaps or runs off screen.
- [ ] **Step 3:** Implement in `reader.js` per the Interfaces (text always added as plain text, never HTML).
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit: "Reader: E on signs, back doors and portals".

### Task 4: The back door remembers the sentence

**Files:**
- Modify: `src/main.js` (`travel`, `enterMuseum`, `restore`)
- Modify: `src/museum.js` (`buildMuseum` options and the back door's `addDoor` call ~1449)

**Interfaces:**
- Consumes: Task 3's back-door shape.
- Produces: trail entries `{ title, door, doorBlock? }`; `doorBlock` is the `block` of the door you took out of that article. `buildMuseum(scene, article, { backTo, backBlock })`; the back door's read info gets `{ back: true, here: article.title, block: backBlock }`. `enterMuseum` passes `backBlock: path.at(-2)?.doorBlock` everywhere it passes `backTo` (forward trips, back trips, restore).

- [ ] **Step 1:** Implement per the Interfaces.
- [ ] **Step 2:** Run `npm test` and `npx vite build`. Expected: pass.
- [ ] **Step 3:** Browser check (dev server, `window.debug.travel` and `debug.step` as in the Milestone 5 checks): Tea → a door → E on the back door shows Tea's sentence with this article highlighted; go back and forward twice, still right; refresh, still right; an old save with no `doorBlock` shows the fallback line.
- [ ] **Step 4:** Commit: "Back doors remember the sentence you came in by".

### Task 5: The six small race fixes

**Files:**
- Modify: `src/setup.js`, `tools/race-server/server.js`, `src/race.js`, `src/wiki.js`, `src/main.js`
- Test: `test/setup-friends.test.js` (new; its own file because the friends' view hides parts of the page), `test/server.test.js`, `test/race.test.js`, `test/wiki.test.js` (new)

**Interfaces:**
- `statsLine(race)` returns `''` when `race.start === race.goal`.
- Friends' view: a link with start = goal shows the note "Start and goal are the same article." and leaves Start race disabled.
- Server: a file path must equal `root` or start with `root + sep`, else 403.
- `currentTitle(title: string) → Promise<string>` in `wiki.js`: `action=query&titles=…&redirects=1&format=json&formatversion=2&origin=*`, returns the redirect target or normalized title, or `title` on any error.
- Run gains `goalNow: string | null`; `isGoal(run, t)` is true for `run.race.goal` or `run.goalNow`. `startRace` sets `run.goalNow` from `currentTitle(race.goal)` without waiting for it.
- `travel()` calls `save()` once `traveling` is false again.
- When `restore()` fails, the error shows with the "Back to race setup" button.

- [ ] **Step 1: Write the failing tests:**
  - `statsLine({ start: 'Tea', goal: 'Tea', connected: false })` → `''`.
  - friends' view `showSetup({ race: { start: 'Tea', goal: 'Tea' }, info: null })` → `#start-race` disabled and `#setup-note` text `'Start and goal are the same article.'`.
  - `GET /..%2Fsite-x%2Findex.html` → status 403.
  - `currentTitle('Octopi')` with a stub `fetch` answering `{ query: { redirects: [{ from: 'Octopi', to: 'Octopus' }] } }` → `'Octopus'`; with a stub that throws → `'Octopi'`.
  - `isGoal({ race: { goal: 'Old name' }, goalNow: 'New name' }, 'New name')` → true; `isGoal({ race: { goal: 'A' }, goalNow: null }, 'B')` → false.
- [ ] **Step 2:** Run `npm test`. Expected: each new test FAILS for the missing behaviour.
- [ ] **Step 3:** Implement per the Interfaces.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Browser check for the two `main.js` fixes (no Node test can reach them): refresh right after a door keeps the new article; a restore whose article fails to load (stub `fetch` to fail) shows the button, and it works.
- [ ] **Step 6:** Commit: "Small race fixes from the Milestone 5 review".

### Task 6: Docs, before/after, and the final check

**Files:**
- Modify: `docs/DESIGN.md` (the sign description in §3, the E description, and ✓ on the Milestone 6 items done)

- [ ] **Step 1:** Update `DESIGN.md`.
- [ ] **Step 2:** Run `npm test` and `npx vite build`. Expected: pass.
- [ ] **Step 3:** Show the user the before/after sign screenshots from Task 2 and an E window of each new kind.
- [ ] **Step 4:** Commit: "DESIGN: section signs and E everywhere".

# Table Doors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each row of a real data table becomes one door (its first link), in the game and in the race link map, and the map is rebuilt to match.

**Architecture:** A new `src/tables.js` turns a `table.wikitable` into one text block, which `parseArticle` adds when it meets the table. A new pure `src/aisle-groups.js` splits a section's blocks into aisles, giving each table its own aisle, and `planAisles` uses it. `tools/linkmap/wikitext.js` reads wikitable rows with the same rule. The map is rebuilt into `-next` folders and swapped in after it passes the check.

**Tech Stack:** Vanilla JS (ES modules), Three.js (untouched here), node:test + linkedom for tests.

**Spec:** `docs/superpowers/specs/2026-12-10-table-doors-design.md`

## Global Constraints

- Only `wikitable` tables count; `clade` and other tables give no doors.
- One door per row: the row's **first wiki link**. If that link can't be a door (red link, link to itself, already has a door in this section), the row gets **no door**: never fall back to a later link.
- A row needs at least one data cell (`<td>` / wikitext line starting with `|`). Header-only rows give none.
- Tables nested inside a table's cell are ignored.
- Never push. Commits use separate `-m` flags, and the last one is exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never build into `dist/`, and never start servers on ports 8787/8788.
- Don't edit `src/reader.js` or `src/hang-pictures.js`. Before editing `src/wiki.js` or `src/museum.js`, run `git status --short src/` and stop if either shows changes you didn't make (the borrowed-pictures session).

## Review Focus

- **A red link first in a row** (an athlete with no article yet): no door for that row, and not the nation next to it. This is pinned in Task 1 and Task 3.
- **A rowspanned first column**: later rows start at the second column, and the game and map must both take that row's first link. This is pinned in Task 1 and Task 3.
- **A picture or flag file link before the name**: file links never count as the row's first link. This is pinned in Task 1 (`File:` anchor) and Task 3 (`[[File:…]]`).
- **A table with nothing linkable** (all plain text): still shows as an aisle you can read, with no doors. This is pinned in Task 1.
- **`sortname` in a paragraph** (not a table): the map now knows it as a link, which matches the game, where it renders as a normal link. This is pinned in Task 3.

---

### Task 1: Read a wikitable into a block (`src/tables.js`)

**Files:**
- Create: `src/tables.js`
- Test: `test/tables.test.js`

**Interfaces:**
- Consumes: `linkTarget(a)` from `src/wiki.js`, passed in (no import cycle).
- Produces: `tableBlock(table: Element, seen: Set<string>, linkTarget: (a)=>string|null) -> block | null`. The block is
  `{ type: 'text', table: true, caption: string|null, text, segments, clusters, links }`, with `clusters` = `[doors]` (one cluster, or `[]`) and `links` = doors. It returns null only when the table has no rows with data cells. The function adds each door to `seen`.

- [ ] **Step 1: Write the failing tests** in `test/tables.test.js`. Set up with `globalThis.DOMParser = DOMParser` (linkedom) and `globalThis.Node ??= { TEXT_NODE: 3, ELEMENT_NODE: 1 }`, then import `tableBlock` and `linkTarget`. Add a helper `table(html)` that parses `<table class="wikitable">…</table>` and returns the element. Tests:
  - `one door per row, from the first link`: rows `<th>1</th><td><a href="/wiki/Michael_Phelps">Michael Phelps</a></td><td><a href="/wiki/United_States">USA</a></td>` and the same with `Katie_Ledecky`, `United_States`. Expect `links` → `['Michael Phelps', 'Katie Ledecky']` and `clusters` → `[['Michael Phelps','Katie Ledecky']]`.
  - `header rows give no door`: a first row of only `<th><a href="/wiki/Gold_medal">Gold</a></th>`. Gold is not in `links`.
  - `already seen: no door and no fallback`: `seen = new Set(['Michael Phelps'])`. For the Phelps row, expect `links` → `['Katie Ledecky']` (not United States).
  - `red link first: no door for that row`: first cell `<a class="new" href="/w/index.php?title=Nobody&redlink=1">Nobody</a>`, then a United States link. That row adds nothing.
  - `file links are skipped`: `<td><a href="/wiki/File:Flag.svg"><img></a> <a href="/wiki/Tea">Tea</a></td>`. Expect `['Tea']`.
  - `rowspan row starts at its own first link`: row 2 has only `<td><a href="/wiki/Swimming">Swimming</a></td>` (its first column is spanned from above). Expect Swimming as row 2's door.
  - `nested tables ignored`: a cell holding `<table><tr><td><a href="/wiki/Inner">x</a></td></tr></table>` before a `/wiki/Outer` link. Expect `['Outer']`.
  - `segments read row by row`: two rows give text lines `"1 · Michael Phelps · USA"` and so on, separated by a `{text:'\n'}` segment. Only the door is a `link` segment.
  - `caption`: `<caption>Most golds</caption>` → `caption === 'Most golds'`. No caption → `null`.
  - `nothing linkable still makes a block`: a plain-text table gives a block with `links: []` and `clusters: []`.

- [ ] **Step 2: Run:** `node --test test/tables.test.js`. Expected: FAIL (cannot find module `src/tables.js`).

- [ ] **Step 3: Implement `tableBlock` in `src/tables.js`.** Rows are the table's own `tr` elements: `table.querySelectorAll('tr')` filtered to `tr.closest('table') === table`. Before reading a row, ignore any cell content inside a nested `table`. The row's candidate links are, in document order, `a` elements that are either `a.new`, `a.mw-selflink`, or `a[href^="/wiki/"]` whose title has no namespace prefix (`File:` and so on: reuse `linkTarget`'s answer, plus treat `href^="/wiki/File:"` as not a candidate) and that aren't `extiw`. The first candidate decides the row: `linkTarget(a)`, if not null and not in `seen`, is the door. Row text: each cell's tidied `textContent`, empty cells dropped, joined with `' · '`. The block's `text` is all rows joined with a space. Add a header comment in the style of `src/wiki.js` explaining the rule and why there's no fallback (the race map must agree).

- [ ] **Step 4: Run:** `node --test test/tables.test.js`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tables.js test/tables.test.js
git commit -m "Tables: one door per row, from the row's first link" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Tables in articles and their own aisles

**Files:**
- Modify: `src/wiki.js` (`parseArticle`'s `visit`)
- Create: `src/aisle-groups.js`
- Modify: `src/museum.js` (`planAisles`, the grouping loop at the top)
- Test: `test/tables.test.js` (parseArticle cases), `test/aisle-groups.test.js`

**Interfaces:**
- Consumes: `tableBlock` (Task 1).
- Produces: `groupBlocks(section) -> Array<{ name: string, blocks: block[] }>` in `src/aisle-groups.js`.

- [ ] **Step 1: Write the failing tests.**
  - In `test/tables.test.js`, add `parseArticle keeps a wikitable as a table block`: HTML `<div class="mw-parser-output"><p>Intro <a href="/wiki/Tea">tea</a></p><div><table class="wikitable"><tr><td><a href="/wiki/Michael_Phelps">MP</a></td></tr></table></div><table class="clade"><tr><td><a href="/wiki/Squid">s</a></td></tr></table></div>`. Expect section 0's blocks to be a paragraph with `['Tea']` and then a block with `table: true` and `links: ['Michael Phelps']`, and no block mentioning Squid.
  - In `test/aisle-groups.test.js`, add `a table gets its own aisle`: a section `{ title: 'Medals', blocks: [p1, tbl, p2] }` (where `tbl.table = true`, `tbl.caption = null`) gives `[{name:'Medals',blocks:[p1]},{name:'Medals: table',blocks:[tbl]},{name:'Medals (cont.)',blocks:[p2]}]`.
  - Add `a caption names the aisle`: `tbl.caption = 'Most golds'` gives the aisle name `'Most golds'`.
  - Add `subheadings still split aisles`: `[p1, {type:'heading',text:'Sub'}, p2]` gives `[{name:'Medals',…},{name:'Sub',…}]`. This is today's behavior.
  - Add `a table under a subheading`: `[{type:'heading',text:'Sub'}, tbl]` gives `[{name:'Sub: table',blocks:[tbl]}]`, with no empty aisle.

- [ ] **Step 2: Run:** `node --test test/tables.test.js test/aisle-groups.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement.** First check `git status --short src/` (see Global Constraints).
  - `src/wiki.js`: import `tableBlock` from `./tables.js`. In `visit`, before the `p, ul, …` branch, add `el.matches('table.wikitable')`: build `tableBlock(el, current.seen, linkTarget)`, and if it isn't null, push it to `current.blocks`. Pending images are **not** attached to a table block, so they wait for the next paragraph. Extend the file's top comment to mention table blocks.
  - `src/aisle-groups.js`: `groupBlocks(section)` is the loop now at the top of `planAisles`, plus the table rule. Empty groups are never returned.
  - `src/museum.js`: `planAisles` calls `groupBlocks(section)` instead of its own loop. Extend the layout comment at the top by one line: a table is an aisle of its own.

- [ ] **Step 4: Run:** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/wiki.js src/aisle-groups.js src/museum.js test/tables.test.js test/aisle-groups.test.js
git commit -m "Tables: each wikitable becomes its own aisle of doors" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: The same rule in the race map's wikitext reader

**Files:**
- Modify: `tools/linkmap/wikitext.js` (`scan`, a new `scanTable`, header comment)
- Test: `test/wikitext.test.js`

**Interfaces:**
- Produces: `extractLinks` behaves as before, plus table rows and `sortname`.

- [ ] **Step 1: Write the failing tests** in `test/wikitext.test.js`:
  - Change the existing `refs, comments, files, tables, galleries dropped` test so its table is `{|\n| [[Cell]]\n|}` with no class. It still expects `['Kept']`.
  - `wikitable: first link per row`: `'{| class="wikitable sortable"\n! No. !! Athlete !! Nation\n|-\n! 1\n| [[Michael Phelps]] || [[United States]] || [[Swimming]]\n|-\n! 2\n| [[Katie Ledecky]] || [[United States]]\n|}'` gives `['Michael Phelps', 'Katie Ledecky']`.
  - `header-only rows give no link`: `'{| class="wikitable"\n! [[Gold medal]] !! Name\n|-\n| [[Tea]]\n|}'` gives `['Tea']`.
  - `sortname`: `'{| class="wikitable"\n|-\n| {{sortname|Michael|Phelps}} || {{flagIOC|USA}}\n|-\n| {{sortname|Ian|Thorpe|Ian Thorpe (swimmer)}}\n|-\n| {{sortname|A|B|nolink=1}} || [[Japan]]\n|}'` gives `['Michael Phelps', 'Ian Thorpe (swimmer)']`. The `nolink` row has no door, not Japan.
  - `sortname in a paragraph`: `'Won by {{sortname|Mark|Spitz}}.'` gives `['Mark Spitz']`.
  - `red or unknown first link still blocks`: a row `| [[Nobody Yet]] || [[Japan]]` gives `['Nobody Yet']` (the map later drops titles it doesn't know).
  - `file before the name`: `| [[File:Flag.svg|20px]] [[Tea]]` gives `['Tea']`.
  - `cell attributes and wrappers`: `| style="text-align:left" | {{nowrap|[[Green tea]]}}` gives `['Green tea']`.
  - `nested tables ignored`: a row whose cell holds `\n{|\n| [[Inner]]\n|}\n` before `[[Outer]]` gives `['Outer']`.
  - `clade tables still skipped`: `'{| class="clade"\n| [[Squid]]\n|}'` gives `[]`.

- [ ] **Step 2: Run:** `node --test test/wikitext.test.js`. Expected: FAIL on the new tests.

- [ ] **Step 3: Implement.**
  - In `scan`'s template branch, add `lower === 'sortname'`: unless a named `nolink` argument is present, emit `unnamed[2] || \`${unnamed[0]} ${unnamed[1]}\``. A `{{sortname}}` in a table row counts as a link for the first-link rule.
  - Add `scanTable(tableText, emit, pageTitle)`. Drop the `{|` line and `|+` caption lines, replace nested tables (any later line-start `{|` up to its `tableEnd`) with nothing, and split the rest into rows at lines starting with `|-`. A row counts if one of its lines starts with `|` (not `|-`, `|+`, `|}`). Its first link is the first raw target that `scan(rowText, collect, pageTitle)` produces and `normalizeTitle` accepts. Emit only that one.
  - In `scan`, a line-start `{|` whose first line matches `/class\s*=\s*"[^"]*\bwikitable\b/` goes to `scanTable`. Other tables are skipped as now.
  - Update the header comment: data tables give one door per row, other tables none.

- [ ] **Step 4: Run:** `npm test`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add tools/linkmap/wikitext.js test/wikitext.test.js
git commit -m "Link map: one door per wikitable row, and sortname links" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: Build into side folders, and check chosen articles

**Files:**
- Modify: `tools/linkmap/paths.js` (`STAGE_DIR`, `MAP_DIR`)
- Modify: `tools/linkmap/validate.js` (`validate` options)

**Interfaces:**
- Produces: `STAGE_DIR = process.env.WIKI_MUSEUM_STAGE || join(DATA_DIR, 'stage')`, with `MAP_DIR` the same way via `WIKI_MUSEUM_MAP`. `validate(graph, { titles })`: when `titles` is given, it checks exactly those instead of the Vital sample.

- [ ] **Step 1: Implement both changes** (each is a single line plus its comment). Run `npm test`. Expected: all pass. There's no test for these: the env change is one line, and `validate` reaches out to Wikipedia.

- [ ] **Step 2: Commit**

```bash
git add tools/linkmap/paths.js tools/linkmap/validate.js
git commit -m "Link map: build into other folders, and check chosen articles" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: Rebuild the map, check it, swap it in

- [ ] **Step 1: Rebuild in the background** (about 1–2 hours), from the existing dump, into side folders:

```bash
WIKI_MUSEUM_STAGE="$HOME/wiki-museum-data/stage-next" WIKI_MUSEUM_MAP="$HOME/wiki-museum-data/map-next" npm run linkmap:build
```

Expected: the build runs all four stages. Stage 4 prints both scores at **95% or above**, and that report is the pass condition. If either score is below 95%, stop and report the worst articles. Don't swap.

- [ ] **Step 2: Spot-check list articles** against `map-next` with `validate(graph, { titles: ['List of multiple Olympic gold medalists', 'List of countries and dependencies by population', 'Taylor Swift albums discography'] })`, using `printReport`. Expected: Michael Phelps is a door in both the game and the map. Write down anything that's only in the game or only in the map.

- [ ] **Step 3: Report on the daily races.** For each day after today in `public/daily.json`, compare its `trips` with `ratePair(graph, idOf(start), idOf(goal)).trips` on `map-next`. Expected output: how many days got shorter. `daily.json` is not changed.

- [ ] **Step 4: Swap.** First check that nothing is listening on 8787 or 8788 (`netstat -ano | grep -E ':878[78] .*LISTEN'`). If something is, stop and ask the owner. Otherwise, rename `map` → `map-old`, `map-next` → `map`, `stage` → `stage-old`, and `stage-next` → `stage`. Tell the owner the old folders can be deleted once they've raced on the new map. Don't delete them yourself.

# Table doors

## Why

Links inside tables never become doors. On "List of multiple Olympic gold
medalists" there is no door to Michael Phelps, because every athlete sits in a
table. List articles are mostly tables, so they feel empty, and paths a player
would expect to take aren't there.

## What we decided (with the owner)

- **Real data tables only.** Tables Wikipedia marks as `wikitable` (medal
  tables, population tables, lists of works). Family-tree diagrams (`clade`),
  layout tables, and anything in infoboxes or navigation boxes stay out.
- **One door per row.** Each row's door goes to the first link in that row.
  On the Olympic list that's the athlete; the nation and sport links in the
  same row don't become doors.
- **Tables stay apart from paragraphs.** A table gets its own aisle in the
  section it's in, never sharing a room with paragraph text.
- **The game and the race map change together**, so race ratings know about
  table doors.

## Goals

- List articles like the Olympic one show doors for their table entries.
- The race link map follows the same rule, so races and solo play agree.
- All existing tests pass; new rules have tests.

## Non-goals

- Every link in a table (the owner first picked this, then settled on one per
  row).
- New room shapes. Tables use the existing rooms: chains, cabinets, and
  pillared halls for big ones.
- Pictures inside tables.
- Changing upcoming daily races in `public/daily.json`.

## Anti-goals

- Octopus-style articles flooded with doors from family trees.
- The game showing table doors that the race map doesn't know about, for the
  common table styles.
- Rebuilding the map in a way that breaks a race night in progress.

## Approaches

1. **Game and race map together (picked).** `src/wiki.js` reads table rows,
   `tools/linkmap/wikitext.js` follows the same rule, and the map is rebuilt
   from the Dec 3 dump. Costs about 1–2 hours of background rebuild, and the
   map builder has to understand a few link-making shortcuts (`sortname`).
2. **Game only.** Quick, but races would rate trips through tables as longer
   than they really are.

## The rule, precisely

Both sides apply the same rule:

- A **data table** is a `<table class="wikitable …">` in the page, or a
  wikitext table whose opening `{|` line has `wikitable` in its class.
- A **row** gets a door only if it has at least one data cell (`<td>`, or a
  wikitext cell starting with `|`). Header-only rows (column titles) get none.
- The row's door is its **first link** to a main article, reading its cells
  left to right, header cells included (the "No." cell on the Olympic list has
  no link, so the athlete wins).
- If that first link already has a door in this section, the row gets no
  door. It does **not** fall back to the row's next link, because the map
  builder can't reliably know which link comes next.
- Tables inside a table cell are ignored.

### On the map side (wikitext)

A row's first link is the first of these, in source order:

- a plain `[[link]]` (not File, Image, Category or Media)
- a link inside a wrapper template such as `{{nowrap|[[X]]}}` or
  `{{sort|key|[[X]]}}` (scanned the way inline templates are today)
- `{{sortname|First|Last}}` → "First Last", or its third argument when one is
  given (`{{sortname|First|Last|Link}}`). `nolink=` turns it off.

Other templates that make links out of nothing (flag templates such as
`{{flagIOC|USA}}`) are not understood. They only matter when they come
before the row's real first link. The map check (below) measures how often
that happens.

## The game side (`src/wiki.js`, `src/museum.js`)

- `parseArticle` visits `table.wikitable` elements (directly, or inside
  wrapper divs as today) and turns each into one block:
  `{ type: 'text', table: true, text, segments, clusters, links }`.
  - **segments**: one line per row, with the row's cell texts joined by
    " · ". The row's door link is a link segment, and everything else is
    plain text, so the reader and display blocks work unchanged.
  - **clusters**: the rows' doors, consecutive rows grouped like list items,
    so the existing door rows and room splitting apply.
  - The section's `seen` set is shared, as for paragraphs.
- `.wikitable` is removed from the `REMOVE` list if it is ever matched there
  (today tables are skipped only because nothing visits them).
- `planAisles`: a table block starts a group of its own. The aisle is named
  after the table's caption when it has one, else "<subsection name>: table".
  Paragraphs after the table continue in a new group with the subsection's
  name. A big table (6+ rooms) becomes a pillared hall, as long lists do now.

## The map side (`tools/linkmap/`)

- `wikitext.js`: data tables are read row by row with the rule above. Other
  tables are still skipped whole. Its header comment is updated.
- **Rebuild without breaking a race night.** The rebuild writes to new
  folders next to the current ones (`stage-next`, `map-next`) and only
  replaces `stage` and `map` once it has finished and passed the check. A
  running race server keeps its map in memory, and the old map stays on disk
  until the swap. No server is started, and nothing is built into `dist/`.
- Run the existing check (stage 4, `validate.js`), which compares the map with
  the game's real doors for 200 Vital articles. Both scores should stay at
  95% or above. Also spot-check a few list articles (the Olympic list, a
  population list, a discography) the same way, and report what's only in the
  game or only in the map.

## Daily races

New doors only add links, so every upcoming daily route still works. Some
days may now be shorter than their trip count and level say. My call: leave
`public/daily.json` unchanged (the file's rule is that pushed days never
change), and report how many upcoming days got shorter, so the owner can
decide whether to re-rate them.

## Tests

- `test/wiki.test.js`: a wikitable gives one door per row from the first
  link; header rows give none; repeated first links give no door and no
  fallback; `clade` and other non-wikitable tables give none; the block's
  segments read row by row.
- museum planning: a table block becomes its own aisle, named from its
  caption, and paragraphs after it go in another aisle.
- `test/wikitext.test.js`: the same cases in wikitext, plus `sortname`
  (two arguments, a link argument, `nolink`), wrapper templates, cell
  attributes (`| style="…" | [[X]]`), and inline `||` cells. The existing
  "tables dropped" test changes to a non-wikitable table.

## Left to the builder

- How the rebuild is pointed at the `-next` folders (a flag on `build.js`, or
  an environment setting), and how the swap is done.
- Exactly how row text is tidied (footnote marks are already removed).

## Coordination

Another session has been building borrowed pictures in `src/wiki.js`,
`src/museum.js`, `src/hang-pictures.js` and `src/reader.js`. Its commits are
in, and the working tree is clean. Before editing `src/wiki.js` or
`src/museum.js`, check that it isn't mid-change. `src/reader.js` and
`src/hang-pictures.js` aren't touched.

# Borrowed pictures: design

## Why

Many Wikipedia articles have no pictures, or only a few, so their museums
show bare walls or the same picture again and again. The museum should feel
full of art (DESIGN.md 5b). Every article's doors lead to other articles,
and most of those have a main picture. Borrowing those pictures fills the
walls with art that belongs nearby: the Octopus door's room shows the
octopus.

## Goals

- An article with **no pictures** of its own fills its empty picture spots
  with the main pictures of the articles it links to.
- An article with **a few pictures** hangs each of its own pictures once
  first (per wing, as today). Borrowed pictures then take the spots that
  would otherwise go to repeats. Repeats come back only when the borrowed
  pictures also run out.
- Each borrowed picture hangs **as close to its own door as possible**: in
  the room with that door if a spot is free, else in the nearest room with
  a free spot.
- Every borrowed picture is **clearly credited**: it says which article it
  comes from, plus the usual author, license and Commons link.
- Entering an article does not get noticeably slower.

## Non-goals

- Articles with enough pictures of their own change nothing.
- The rotunda's centerpiece stays the article's own top picture. It is
  never borrowed (a borrowed one would look like the article's own).
- No borrowing from more than one door away, and no borrowing of pictures
  other than a linked article's main picture.
- No caching of articles or pictures between visits.

## Anti-goals (a failure even if it works)

- Entering an article hangs or waits seconds because Wikipedia is slow.
- A borrowed picture is mistaken for the article's own picture.
- Doors, plaques, how races are run and scored, or other existing picture rules
  change.
- Non-free pictures (logos, album covers) appear.

## Constraints

- Only Commons-hosted, free pictures, as today.
- Wikimedia's standard thumbnail sizes: 250 px wide on the wall (shrunk to
  128 px by `loadPicture`), 960 px in the E window.
- Identify with the existing `Api-User-Agent` header. No personal info in
  requests.
- **Solo play and races alike (owner's decision):** borrowing runs
  everywhere, including race nights, daily races and race links. Because
  the race clock keeps running while the next article loads, the time
  limit is short: **0.8 s** for all borrowing work. The one exception
  (owner's request) is the first article of a page visit, which gets
  **1.6 s** because a cold connection is slower. It lands before race
  clocks run: a race night's start article loads during the countdown,
  and solo and daily clocks start on the first step in. A refresh mid-race
  pays the longer limit once. Racers on slow
  connections may see fewer borrowed pictures than others. Doors never
  change, so the race itself is the same.
- `fetchArticle(title)`: the signature is unchanged, and the return shape
  is unchanged apart from the added `borrowed` array. `main.js` needs no
  change.
- Don't touch `tools/race-server/`. `dist/` is never built into, and no
  servers run on ports 8787/8788.
- Tests: `npm test` (node:test + linkedom).

## Approaches

1. **Fetch before building, only when needed (chosen).** After the article
   is parsed, decide whether it needs borrowing. If it does, send one
   request for the main pictures of up to 50 doors (in parallel with the
   article's own credit check), and then check their credits. This costs one
   extra short round trip, only for picture-poor articles, under a time
   limit. All the hanging logic stays in the pure layout code, so it's
   easy to test.
2. **Build first, add borrowed pictures afterward.** No wait at all, but
   the museum is built as merged frames, so adding pictures to a finished
   museum means rebuilding parts of it while the player walks around. It's
   riskier for race nights, and frames could pop in. Rejected.
3. **Fetch door pictures in parallel with the article** (`generator=links`).
   This adds no wait, but Wikipedia returns at most 50 page images per
   request, in alphabetical link order, including navbox links that aren't
   doors. So it would often borrow from the wrong articles. Rejected.

The owner picked 1.

## Design

### Fetching (`src/wiki.js`)

- `fetchArticle` parses as today. Then, if `needsBorrowing(article)`, it
  fetches borrowed pictures. Their page images are fetched in parallel with
  `addImageCredits` for the article's own pictures; their credits are
  fetched after both are back (see "Order" below). The result is
  `article.borrowed`, an array (empty when nothing is borrowed).
- `needsBorrowing(article)` (pure, exported): true when the article has
  fewer distinct own pictures than text blocks, counted **after** the
  Commons filter. Each room has several
  picture spots, so fewer pictures than paragraphs means the walls will
  otherwise repeat or stay bare. *(Builder's call on the exact threshold if
  testing shows a better one; it must be true for zero pictures and false
  for picture-rich articles.)*
- `borrowCandidates(article, limit = 50)` (pure, exported): the door titles
  to borrow from. Every block's `links`, See also included, deduplicated,
  never the article itself. When there are more than 50, pick round-robin
  across sections in reading order, so every wing gets a share.
- **Order, so non-free pictures don't hide bare walls** *(my call)*: logos
  and covers are only dropped by the credit check, so the real count is
  known late. The page-image request (request 1) is sent **in parallel
  with** the own credit check whenever the *parsed* count would need
  borrowing under a looser rule (fewer own pictures than twice the text
  blocks). Once both are back, `needsBorrowing` decides on the filtered
  count. If it says no, the page images are thrown away; if yes, request 2
  runs. Extra wait: about one short round trip, only for picture-poor
  articles. A picture-rich article sends no page-image request.
- **Request 1 (page images):** `action=query&prop=pageimages&titles=…`
  (up to 50) `&piprop=thumbnail|name&pithumbsize=250&pilicense=free&redirects=1`.
  Map normalized and redirected titles back to the door title, so the
  picture's `from` is the title as the door shows it. Doors without a page
  image are skipped. Drop pictures whose file is already one of the
  article's own (same file), and keep only the first door for a file that
  several doors share.
- **Request 2 (credits, after the page images and the own credit check):**
  `prop=imageinfo&iiprop=extmetadata|url&iiurlwidth=960` for the borrowed
  files. As with own pictures, keep only `imagerepository === 'shared'`
  (Commons). It supplies the artist, the license and `large` (the 960 px
  thumbnail URL). The `aspect` comes from the page-image thumbnail's
  width / height.
- A borrowed picture has the normal image shape plus `from`:
  `{ file, src, large, caption, aspect, credit, from }`. Its `caption` is
  the linked article's title (page images have no caption).
- **Time limit:** all borrowing work runs under one 0.8 s `AbortController`
  timeout (1.6 s for the first article of a page visit, see Constraints).
  The longer limit is used up when its timer starts, not when the article
  is asked for, so a failed parse doesn't use it up. On timeout, error or
  offline, `article.borrowed = []` and the museum builds exactly as today. The own-picture credit check is never
  delayed or broken by borrowing.

### Hanging (`src/museum.js`)

- `buildMuseum` passes `article.borrowed ?? []` along with the pool to
  `planAisles` and `buildHallway`. `planAisles(section, pool, borrowed = [])`
  keeps its current behavior when `borrowed` is empty.
- `hangPictures(rooms, pool, borrowed)`, in order, per wing:
  1. The wing's own pictures near their paragraph (unchanged).
  2. **Reserve** enough free spots for the article's other own pictures
     not yet in this wing (so each own picture still appears once per wing
     when spots allow).
  3. **Borrowed, near their doors:** for each borrowed picture whose `from`
     is a door in this wing, in room order, hang it in the room with that
     door, else the nearest room with a free spot (the same outward search
     as step 1), stopping when only reserved spots remain. Within a room,
     prefer the free spot nearest that door when the layout knows it
     (builder's call how).
  - **Never in text spots** *(my call)*: borrowed pictures never take a
    spot that presents a picture as the paragraph's illustration: the
    display block's front and back (above its text) and a reading room's
    `feature` spot. In the hallway, never the first spot (the wing's main
    picture, facing the rotunda doorway). Those stay with own pictures,
    or empty as today.
  4. Fill with the article's own pictures not yet used in this wing (today's
     step 2, but without repeats).
  5. Fill with borrowed pictures not yet in this wing: leftovers from
     step 3, then borrowed pictures from other wings' doors.
  6. Repeats as today (least used, as far apart as possible, at most
     `MAX_REPEATS`, never twice in a room), choosing from own and borrowed
     pictures.
  With an empty `borrowed`, steps 2, 3 and 5 do nothing, and the result is
  identical to today's.
- **Hallway preview:** the wing's own pictures, then the article's others,
  then borrowed pictures from this wing's doors, then other borrowed
  pictures.
- **Centerpiece:** unchanged (own pictures only).
- `addPicture` passes the image through as today. A borrowed image carries
  `from` in `userData.read.image`.

### Credit (`src/reader.js`)

- **Aiming:** the kicker reads `Borrowed image` (in place of `Image`), and
  the title is the linked article's title, for example "Octopus".
- **E window:** the kicker reads `Borrowed image · <wing>`. Under the
  picture, the caption reads "From the article Octopus, through a door in
  this museum." The usual author · license · via Wikimedia Commons line
  follows.

### Docs

- `docs/DESIGN.md` 5b gets a "Borrowed pictures" bullet list summarizing the
  rules above.

## Tests

- `wiki.test.js`: `needsBorrowing` (zero pictures → true; rich → false);
  `borrowCandidates` (dedupe, skips self, round-robin when there are more
  than 50, includes See also); a fetch mock showing borrowed pictures with
  `from`, credits, non-Commons dropped, own files dropped, redirect mapping;
  timeout or failure gives `borrowed: []` with own pictures intact; a
  picture-rich article sends no page-image request.
- Museum layout (pure `planAisles`): an article with no own pictures hangs a
  door's borrowed picture in that door's room; few own pictures each appear
  once per wing before any borrowed picture, and borrowed pictures appear
  before repeats; empty `borrowed` gives the same layout as today.
- Reader: borrowed kicker and credit line; a normal image unchanged.

## Left to the builder

- The exact `needsBorrowing` threshold (within the rule above).
- The internal structure of the reservation in `hangPictures`.
- The exact wording of the credit lines, keeping "Borrowed" and the source
  article's name.

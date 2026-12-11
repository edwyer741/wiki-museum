# Borrowed Pictures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Articles with few or no pictures fill their empty wall spots with the main pictures of the articles their doors lead to, hung near those doors and clearly credited.

**Architecture:** `src/wiki.js` decides whether an article needs borrowing and fetches linked articles' page images and credits, all under a 0.8 s limit, and adds `article.borrowed`. The picture-hanging logic moves out of `src/museum.js` into a pure `src/hang-pictures.js`, which gains borrowed steps. `src/reader.js` labels borrowed pictures.

**Tech Stack:** Vite + Three.js in the browser; MediaWiki Action API; tests with `node --test` + linkedom.

**Spec:** `docs/superpowers/specs/2026-12-10-borrowed-pictures-design.md`

## Global Constraints

- Only Commons-hosted free pictures (`imagerepository === 'shared'`), and page images requested with `pilicense=free`.
- Thumbnail sizes: `pithumbsize=250` for the wall, `iiurlwidth=960` for the E window.
- Every request sends the existing `Api-User-Agent: APP_ID` header and `origin=*`. No personal info in any request.
- All borrowing work runs under one 0.8 s limit (`AbortSignal.timeout(800)`). On timeout or error: `article.borrowed = []`, and own pictures are unaffected.
- `fetchArticle(title)` keeps its signature; `main.js` is not changed. Borrowing runs in solo play and races alike.
- Never borrow for the rotunda centerpiece; never put borrowed pictures in kiosk front/back spots, `feature` spots, or the hallway's first spot.
- With an empty `borrowed`, the museum layout is identical to today's.
- Never build into `dist/`, never start servers on ports 8787/8788, never push. Commits: separate `-m` flags, the last one exactly `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

## Review Focus

1. A door title that Wikipedia normalizes or redirects (`octopus` → `Octopus`, `Octopi` → `Octopus`): the borrowed picture's `from` is the title as the door shows it, so it still hangs by its door. Test in Task 2.
2. Two doors whose articles share the same main picture, or a door whose main picture is already one of the article's own: it hangs once, as own or as the first door's. Test in Task 2.
3. An article with own pictures that are all non-free (logos): the filtered count is 0, so it borrows. Test in Task 2.
4. A wing whose doors have no borrowed pictures while other wings' doors do: its empty spots still get other wings' borrowed pictures (step 5), never kiosk front/back or feature spots. Test in Task 3.
5. Wikipedia slow or offline: entering still works with today's walls within ~0.8 s extra. Test in Task 2 (a fetch that never resolves until aborted).

---

### Task 1: Pure borrowing helpers in `wiki.js`

**Files:**
- Modify: `src/wiki.js`
- Test: `test/wiki.test.js`

**Interfaces:**
- Produces: `needsBorrowing(article, factor = 1) -> boolean`: true when the number of distinct own image files (`block.images[].file` across all sections) is `< factor * (number of blocks with type 'text')`.
- Produces: `borrowCandidates(article, limit = 50) -> string[]`: door titles in reading order: every text block's `links`, See also sections included, deduplicated, never `article.title`. When there are more than `limit`, take them round-robin across sections (the 1st of each section, then the 2nd of each, …), and return them in that pick order.

- [ ] **Step 1: Write the failing tests** in `test/wiki.test.js` (import the two helpers). Build articles inline as `{ title, sections: [{ title, blocks: [{ type: 'text', links: [...], images: [...] }] }] }`.
  - `needsBorrowing` with zero images and 2 text blocks → `true`; with 3 distinct files over 2 text blocks → `false`; the same file twice over 2 text blocks counts once → `true`; `factor = 2` with 3 files and 2 blocks → `true`; heading blocks don't count.
  - `borrowCandidates` dedupes `['B','C']` + `['C','D']` → `['B','C','D']`; skips a link equal to `article.title`; includes a See also section's links; with 3 sections of 40 links each and `limit = 50`, returns 50 titles whose first three are the first link of each section, and each section contributes 16 or 17.
- [ ] **Step 2: Run** `node --test test/wiki.test.js`. Expected: FAIL (the exports are missing).
- [ ] **Step 3: Implement** both functions in `src/wiki.js`, exported, near `addImageCredits`.
- [ ] **Step 4: Run** `node --test test/wiki.test.js`. Expected: PASS.
- [ ] **Step 5: Commit** (`git add src/wiki.js test/wiki.test.js`), message "Borrowed pictures: decide when to borrow, and from which doors".

### Task 2: Fetching borrowed pictures in `fetchArticle`

**Files:**
- Modify: `src/wiki.js` (`fetchArticle`, `addImageCredits`)
- Test: `test/wiki.test.js`

**Interfaces:**
- Consumes: `needsBorrowing`, `borrowCandidates` (Task 1).
- Produces: `article.borrowed: Array<{ file, src, large, caption, aspect, credit: { artist, license }, from }>`, always present (empty when nothing is borrowed). `file` is `"File:<name>"` (same form as own images), `caption === from` (the door title), `src` is the 250 px page-image thumbnail, `large` is the 960 px `thumburl`, and `aspect = thumbnail.width / thumbnail.height`. Order: `borrowCandidates` order.

- [ ] **Step 1: Write the failing tests.** In `test/wiki.test.js`, set `globalThis.DOMParser` from linkedom and `globalThis.Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 }`. Mock `globalThis.fetch(url, opts)` with a router on `new URL(url).searchParams`: `action=parse` returns a small article HTML (`<div class="mw-parser-output"><p>… <a href="/wiki/Squid">squid</a> <a href="/wiki/octopus">octopus</a> …</p></div>`, no images, plus a variant with images); `prop=pageimages` returns `{ query: { normalized: [{from:'octopus',to:'Octopus'}], redirects: [...], pages: [{ title, pageimage, thumbnail: { source, width, height } }] } }`; `prop=imageinfo` returns pages with `imagerepository`, `extmetadata` and `imageinfo[0].thumburl`. Record which `prop`s were requested. Tests:
  - `fetchArticle borrows door pictures for a bare article`: `borrowed` has `{ from: 'octopus', caption: 'octopus', file: 'File:Octo.jpg', src, large: <thumburl>, aspect, credit }` (the door's own spelling survives normalization), and the same for a redirected title.
  - `borrowed pictures that are not on Commons are dropped` (`imagerepository: 'local'`).
  - `a door picture that is already the article's own is not borrowed`, and `two doors with the same picture borrow it once (the first door)`.
  - `an article whose own pictures are all non-free borrows`: the parse HTML has one figure, imageinfo marks it `local`, and page images exist → own images empty, `borrowed` non-empty.
  - `a picture-rich article sends no page-image request`: 3 own Commons images on 1 paragraph → no `pageimages` request, `borrowed` deep-equals `[]`.
  - `slow borrowing gives up and keeps own pictures`: the `pageimages` route returns a promise that rejects only when `opts.signal` aborts → `fetchArticle` resolves with `borrowed: []` and own images credited. Use `mock.timers` or a real wait; the test must finish in under 2 s.
- [ ] **Step 2: Run** `node --test test/wiki.test.js`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Refactor the batching inside `addImageCredits` into `fetchCredits(files, { signal, largeWidth } = {}) -> Map<file, { artist, license, large? }>` (same Commons rule and normalized mapping; adds `iiprop=extmetadata|url&iiurlwidth=<largeWidth>` and reads `thumburl` when `largeWidth` is set). `addImageCredits` keeps its behavior on top of it. Add `fetchPageImages(titles, signal) -> Array<{ from, file, src, aspect }>` (one request, `prop=pageimages&piprop=thumbnail|name&pithumbsize=250&pilicense=free&redirects=1`, `titles` joined by `|`; map back through `normalized` then `redirects` to the door title; skip pages without `pageimage`). Then `fetchArticle`:
  ```js
  const article = parseArticle(...);
  const signal = AbortSignal.timeout(800);
  const pagesP = needsBorrowing(article, 2)
    ? fetchPageImages(borrowCandidates(article), signal).catch(() => [])
    : Promise.resolve([]);
  await addImageCredits(article);           // in parallel with pagesP
  const pages = await pagesP;
  article.borrowed = needsBorrowing(article) && pages.length
    ? await borrowedWithCredits(pages, article, signal).catch(() => [])
    : [];
  ```
  `borrowedWithCredits` drops own files and duplicate files (keeping the first), calls `fetchCredits(files, { signal, largeWidth: 960 })`, keeps only credited files, and builds the objects. Pass `signal` to every borrowing `fetch`.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Commit** (`git add src/wiki.js test/wiki.test.js`), message "Borrowed pictures: fetch linked articles' main pictures, within 0.8 s".

### Task 3: Hanging borrowed pictures near their doors

**Files:**
- Create: `src/hang-pictures.js` (moved from `src/museum.js`: `hangPictures`, `compare`, `MAX_REPEATS`)
- Modify: `src/museum.js` (`planAisles`, `buildHallway`, `buildMuseum`; delete the moved code and import it)
- Test: `test/hang-pictures.test.js`

**Interfaces:**
- Consumes: `article.borrowed` (Task 2).
- Produces: `hangPictures(rooms, pool, borrowed = [])`, where `rooms[i]` is `{ clusters: string[][], images, spots: object[] }` and it sets `spot.image`. It also produces `canBorrow(spot) -> boolean` (false for `kind 'kiosk'` with `face 'front'|'back'`, and for `kind 'feature'`), and `planAisles(section, pool = [], borrowed = [])`.

- [ ] **Step 1: Move without changing behavior.** Move `hangPictures`, `compare` and `MAX_REPEATS` into `src/hang-pictures.js` (no Three.js import), export `hangPictures`, and import it in `museum.js`. Write `test/hang-pictures.test.js` with hand-built rooms (spot lists shaped like `layoutRoom`/`layoutReadingRoom`: `{kind:'far'}`, `{kind:'kiosk',face:'front'}`, …, side-wall items `{ width, t }`), and add golden tests that pin today's results: 3 rooms × 8 spots with a pool of 2 images and 1 room-own image → assert the exact file in every spot (record the values from the moved code before editing it); a pool of 0 → only room-own images hung.
- [ ] **Step 2: Run** `node --test test/hang-pictures.test.js`, then `npm test`. Expected: PASS. Commit "Pictures: move hanging into its own file" (`git add src/hang-pictures.js src/museum.js test/hang-pictures.test.js`).
- [ ] **Step 3: Write the failing tests** for borrowed pictures:
  - `a bare wing hangs a door's picture in that door's room`: no own images, `borrowed = [{file:'File:Sq.jpg', from:'Squid'}]`, and room 2's clusters contain `'Squid'` → that picture is in room 2.
  - `borrowed pictures never take text spots`: every spot holding a borrowed image passes `canBorrow`; kiosk front/back and feature hold none, even when they're the only free spots.
  - `own pictures appear once per wing before borrowed ones`: a pool of 3 own images and 2 borrowed, with enough spots → every own file appears in the wing before any own file repeats, and both borrowed appear.
  - `borrowed pictures come before repeats`: a pool of 1 image, 2 borrowed and 10 spots → each borrowed picture appears before the own image's 2nd use, and repeats stay ≤ 4 per file and never twice in a room.
  - `other wings' door pictures fill leftover spots`: `borrowed` whose `from` is not a door in these rooms → still hung, in `canBorrow` spots.
  - `empty borrowed leaves the golden results unchanged` (the Step 1 goldens, called with `[]`).
- [ ] **Step 4: Run** `node --test test/hang-pictures.test.js`. Expected: the new tests FAIL.
- [ ] **Step 5: Implement** the spec's steps in `hangPictures`:
  1. Own room images near their paragraph (unchanged).
  2. `reserve` = the number of pool files not yet in these rooms (capped by the free spots).
  3. For each borrowed picture whose `from` is in some `rooms[i].clusters.flat()`, in room order: search outward from `i` (the same alternating search as step 1) for a room with a free spot where `canBorrow`, and the picture isn't already in that room. Hang it while `freeSpots - reserve > 0`.
  4. The level loop with pool images whose use count is 0.
  5. The level loop with borrowed pictures whose use count is 0, only in `canBorrow` spots (in-wing doors first, then the rest, in `borrowed` order).
  6. Today's repeat loop over `[...pool, ...borrowed]` (borrowed only where `canBorrow`).
  In `museum.js`: `planAisles(section, pool, borrowed)` passes `borrowed` through; `buildMuseum` passes `article.borrowed ?? []` to `buildWingRoom`/`planAisles` and puts it in the hallway `ctx`; `buildHallway`'s `preview` order becomes own wing images, then other pool images, then borrowed pictures whose `from` is in this section's links, then other borrowed pictures (deduped by file). Its first `hang` (the main picture facing the doorway) is skipped if that image has `from`. The centerpiece is unchanged.
- [ ] **Step 6: Run** `npm test`. Expected: all PASS.
- [ ] **Step 7: Commit** (`git add src/hang-pictures.js src/museum.js test/hang-pictures.test.js`), message "Borrowed pictures: hang them near their doors, after the article's own".

### Task 4: Credit in the title box and E window, docs, and a check in the browser

**Files:**
- Modify: `src/reader.js` (the image branches of the aim box and `open`, `imageView`), `docs/DESIGN.md` (section 5b)
- Test: `test/reader.test.js`

**Interfaces:**
- Consumes: an image with `from` (Task 2), passed through `userData.read.image` by `addPicture` (unchanged).

- [ ] **Step 1: Write the failing tests** in `test/reader.test.js`:
  - Aiming at `{ kind: 'image', title: 'Octopus', image: { …, from: 'Octopus' } }` → `.reader-box` kicker `Borrowed image`, title `Octopus`.
  - E on it → kicker `Borrowed image · Introduction`, the figcaption is `From the article Octopus, through a door in this museum.`, and the credit line still holds `artist · license · via Wikimedia Commons`.
  - A normal image keeps kicker `Image` / `Image · <section>` and its own caption.
  (Find the aim-box method name and selectors in `reader.js` and the existing tests.)
- [ ] **Step 2: Run** `node --test test/reader.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** in `src/reader.js`, branching on `info.image?.from`.
- [ ] **Step 4: Update** `docs/DESIGN.md` 5b with a "Borrowed pictures" list: when (fewer free pictures than paragraphs), from where (doors' main pictures, up to 50, round-robin by wing), where they hang (near their door; never text spots, the hallway's first spot or the centerpiece; after own pictures, before repeats), credit wording, the 0.8 s limit, and that races borrow too.
- [ ] **Step 5: Run** `npm test`. Expected: all PASS.
- [ ] **Step 6: Check in the browser.** Start the `wiki-museum` dev server from `.claude/launch.json` (port 5173). Open a short article with no pictures (for example a small village or a minor person stub): borrowed frames appear beside doors, aiming at one shows "Borrowed image", E shows the credit, and the console has no errors. Open a picture-rich article (Octopus): the network log shows no `pageimages` request. Take a screenshot as proof.
- [ ] **Step 7: Commit** (`git add src/reader.js test/reader.test.js docs/DESIGN.md`), message "Borrowed pictures: credit them, and note the rules in the design".

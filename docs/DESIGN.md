# Wiki Museum — Design Document

*Working title. Last updated 2026-12-01 (Milestone 2).*

## 1. Concept

Wiki Museum is a browser-based, first-person **wiki race**. Players start in one
Wikipedia article and try to reach a goal article using only the article's links.

Each article is a **museum building** you walk through. The article's links are
**doorways**. Walking through a doorway takes you to the linked article's museum.

**Design pillar: exploration first.** Reaching the goal ends the race, but the fun
is the journey: wandering into strange articles and finding things you didn't
know. When a choice is between "faster" and "more interesting to explore," lean
toward exploring — as long as the player always feels oriented.

## 2. Look and feel

- **PlayStation 1 style**, as a deliberate choice that also keeps the game light:
  - Low internal resolution (about 320×240), scaled up with sharp pixels.
  - Vertex "wobble" (positions snapped to a coarse grid).
  - Low-poly geometry, small pixelated textures, limited colors and dithering.
  - Distance haze. This is both authentic and practical: it hides how far
    the player can see.
- **Quiet, contemplative, bright and airy** (chosen 2026-12-02). The museum
  sits in a bright, warm, featureless sky: warm white straight up, fading to
  light yellow at the horizon, with no ground (a warm void). The haze is the
  horizon's light yellow, so distant things fade into the sky instead of
  into darkness. **Skylights** (openings with a short marble shaft, 0.5 m deep) let the
  sky in throughout the museum, each with a soft beam of light to the floor.
  Negative space is fine: walls stay quiet, with no decorative objects that
  would pull focus from the article.
- First-person view. **WASD** to move, **mouse** to look (browser Pointer Lock).
  Tap Shift to sprint: it stays on while you keep moving, and stopping ends it.
- Desktop only (keyboard and mouse). Phones and tablets aren't supported.

## 3. Article → museum layout

The main goal of the layout is to be **intuitive**. Links must never feel randomly
scattered. A player should be able to reason: "this link is probably in the
*History* wing, so I'll go there."

### 3.1 Structure (built in Milestone 2)

```
                 wing 2         wing 3
                    \            /
          wing 1 --- [ ROTUNDA ] --- wing 4      Wings go around the rotunda
                    /     ^      \               left to right, in article
                 ...   entrance   ...            order.

   Inside a wing:

     corridor ──► [ central hall ]──┬── aisle: subsection 1 (left)
                                    ├── aisle: subsection 2 (right)
                                    └── aisle: subsection 3 (left) ...
```

- **Rotunda (main area).** Where you arrive. Short hallways (see 3.5) lead to the wings. It has a high ceiling. The
  article title hangs high in the middle (above the centerpiece picture) and
  turns to face you wherever you stand. Each section of the article is a **numbered, labeled doorway** (its name on a big
  5.2 × 2 m plaque above, which never makes the rotunda bigger) around
  the walls ("1. Introduction", "2. History", ...), in reading order from left
  to right, so you can see the sections at a glance and pick one.
- **Section wings.** One wing per top-level section, including the
  Introduction (the article's lead). Each wing has its own wall color. A
  corridor leads to a central hall, and **each subsection is its own side
  aisle**, with its name over the entrance. Aisles alternate left and right in
  article order. A very long subsection continues in a "(cont.)" aisle.
- **Inside an aisle: a room chain.** Each aisle is a row of small gallery
  rooms, **one room per paragraph**, connected by doorways. One path in, one
  out, so it's hard to get lost:

  ```
  spine ─┐  ┌──────────────┐  ┌──────────────┐
         │  │  D D    P  D │  │  D    D    D │    ¶ = display block
         └──┤     [¶]      ├──┤     [¶]      │    D = door
            │P  D    D D  P│  │P   D D D    P│    P = picture
            └──────────────┘  └──────────────┘
  ```

  Rooms are 9 m wide, so there's plenty of space to walk between the
  display and the doors. A tall **display block** stands in the middle of
  each room, with **pictures on all four sides**. The side facing the
  entrance also has the paragraph's text on a small panel under its
  picture (the back has the next part of a long paragraph). The text isn't
  meant to be read from afar: press E. The doors for **that paragraph's
  links** are **spread evenly along the side walls**, with pictures in the
  gaps between them. A paragraph with more than 8 links continues in the next room.
  Subsections of 2–5 rooms are room chains.
- **One-paragraph subsections: a cabinet room.** A subsection that fits in
  one room is a small square room (9 × 9 m, a little deeper with 4+ doors),
  for focused viewing. Doors wrap around **three walls**: the far wall (what
  you see walking in) takes the first doors that fit (up to two side by
  side), the rest are shared between the side walls. The display block
  stands in the center. Gaps between doors get **two pictures stacked**
  (salon-style), so the walls look full; in articles with few pictures, the
  upper row stays empty.
- **No links: a reading room.** A one-paragraph subsection with no links is
  a shallower room (9 × 6 m) with a **wooden bench** in the middle instead of
  a display block, so it's obvious from the doorway that there are no
  doors. The paragraph's picture and text hang in the middle of the far
  wall (E reads it), between stacked pairs of pictures.

  ```
  spine ─┐ ┌───────────┐
         │ │ D   P   D │
         └─┤ P  [¶]  P │
           │ D   P   D │
           └───────────┘
  ```
- **Big subsections: a pillared hall.** A subsection with **6 or more
  rooms** is one large, open room instead, 12 m wide with a 6.5 m ceiling,
  so walking in from the central hall feels like it opens up. Each room's
  worth of paragraph is a **slice** across the hall: its display block is a
  **marble pillar from floor to ceiling** in the middle, and a **bay** on
  each side wall holds its doors. Short **fins** of wall (1.5 m) jut from the
  walls between bays; nothing spans the hall, so each opening between bays
  runs floor to ceiling and the hall reads as one room. There's 3.2 m to
  walk between a pillar and the fins. Pictures hang between the doors, on
  the fins, in a **high row above the doors**, and on the end walls. A hall
  holds up to 10 slices; a longer subsection splits **evenly** into
  "(cont.)" halls (13 → 7 + 6).

  ```
  spine ─┐ ┌────┬────┬────┐
         │ │ D  │ D  │ D  │   ┬ ┴ = fins between bays
         └─┤ █    █    █  │   █ = pillar (display block)
           │ D  │ D  │ D  │
           └────┴────┴────┘
  ```
- **Marble trim.** Pillars, display blocks, the rotunda's centerpiece,
  window frames and bars, portal arches, door frames, bench legs and
  skylight shafts are one solid, warm light marble (no pattern), a touch
  brighter and smoother than the walls. The fins between bays in pillared
  halls are plain wall.
- **Wing layout.** Each side of the central hall stacks its own aisles, each
  as wide as it needs, so a 9 m room chain can sit across from a 12 m hall.
- **Rewards at dead ends.** The far wall of every room chain and pillared
  hall has a **portal**: a chunky marble arch around a glowing, slowly
  swirling purple and gold surface, with a "↩ Rotunda" plaque. The fog
  doesn't apply to it, so it glows from down the aisle. Walking in fades
  briefly and puts you in the rotunda, in front of the wing you left, facing
  the middle (no loading; the path log doesn't change). A big window on
  each side of the portal (in place of pictures; 1.8 × 2.7 m in a room
  chain, 3 × 4.1 m in a pillared hall) lets in the sky and slanting light,
  like the central hall's window. The end of each
  wing's central hall has a **window** (3 m wide, marble frame and bars, not
  walkable) onto the sky, with a beam of light slanting in onto the floor.
  Cabinets and reading rooms have neither.
- **Skylights.** A large round one (an oculus, 8 m across, so its light takes in the
  whole title plaque) over the rotunda's
  centerpiece; a row down the middle of each central hall (about one every
  9 m) and each pillared hall (between the pillars); one over the display in
  every gallery room, cabinet and reading room; one in each chamber of the
  hallways from the rotunda.
- **Benches in the central halls.** The reading-room bench (one design for
  every bench), set lengthwise against the wall on long blank stretches
  between doorways: never under a doorway's sign, at most one per stretch,
  alternating sides, and never two across from each other, so at least 3 m
  of the 3.7 m hall stays clear. No other objects fill blank walls (the
  look is quiet; see 2).
- **Benches in pillared halls.** The same bench, in the open middle between
  two pillars, under every other skylight, its long side parallel to the
  door walls; only where there's room to walk around both ends. Sparse on
  purpose: they're atmosphere, not function.
- **Door clusters.** Links that sit right next to each other in the text
  (separated only by a comma, "and", "or", a slash, or a new list line, like
  "squid, cuttlefish and nautiloids") become **doors side by side**. Other
  links are spaced apart. Clusters are at most 5 doors long.
- **"See also" wing.** If the article has a See also section, it's its own wing
  with gold walls. This is especially useful for short articles with few links.
- **Order follows reading order.** Doors appear next to the text they come from,
  so a door's location matches where the link is in the article.

### 3.2 Small articles

Short articles use the same structure, with fewer wings and aisles. The
rotunda always has at least 6 sides; unused sides are plain walls.

### 3.3 Other aisle layouts (ideas for later)

Kept for adding variety later (for example, different layouts for different
articles), or in case the main design changes. The code is set up so another
layout only needs its own planning and building functions (see
`planAisles`, `buildRoomChain` and `buildPillaredHall` in `src/museum.js`).

- **Alcoves.** A straight aisle where each paragraph is a recessed alcove off
  to the side, holding the text stand and that paragraph's doors. Everything
  stays visible from the aisle.
- **Freestanding partitions.** An open hall with partitions in the middle,
  doors on both faces, so you weave between them. (Considered for big
  subsections; side bays were chosen instead, to keep the long view.)
- **Octagonal cabinet.** Considered for one-paragraph subsections; the
  square cabinet was chosen (simpler, more wall for pictures).

### 3.4 Traveling between articles (built in Milestone 3)

- **Walking into a door** while facing it takes you to that article. Walking
  past a door along a wall doesn't trigger it.
- **Transition.** The screen fades to the fog color and shows "Entering" and
  the destination's title while the article loads (at least about 1 second),
  then fades into the new museum's rotunda. *Possible polish later: a short
  walkable corridor instead of a fade.*
- **Back door.** The rotunda's entrance wall has a door back to the previous
  article ("← Octopus"). Going back puts you in front of the door you left
  through, facing into its room. In a race it works too, and counts as a trip.
- **Path log.** The pause screen shows the articles visited so far
  ("Octopus → Squid → ..."). The address bar also updates, so refreshing the
  page reloads the current article.
- If an article fails to load, the transition screen says so, and you're
  put back just outside the door.

### 3.5 Labyrinth and loading

- Only **one article is loaded at a time**. Walking through a door unloads the
  current museum and builds the next one. Articles already visited are kept
  in memory, so going back is instant.
- **Only one wing exists at a time ("impossible" space).** Wings overlap
  each other in space, so a map of a whole article would be impossible, but
  you never see two at once. Walking into a wing's hallway makes that wing
  the real one and removes the previous one. This keeps huge articles (like
  "United States") light, and lets each wing take any shape without
  bumping into the others.
- **Short hallways.** Each hallway is three small chambers (about 10 m in
  all), separated by two walls with gaps on alternate sides, so you weave
  through. No line of sight passes both gaps, so the wing can never be
  seen from the rotunda; that's what hides the swap. The chambers preview
  the wing: its pictures on the walls, and a directory sign (the "wing
  board") listing its subsections and how many rooms each has. Its title
  matches the rotunda sign ("3. History") in large letters; a wing with no
  subsections just says how many rooms it has.
- **Sign style** (Milestone 6): everything that helps you find your way
  (door plaques, the rotunda signs, the wing boards, the subsection signs)
  is dark brown with gold letters; cream is only for the article's own text
  (the paragraph panels). The rotunda sign and the subsection signs show
  only a name; aiming at them adds their size, and E shows everything
  (see 5).
- Rules that keep the trick working: a wing must stay entirely beyond its
  hallway (never overlapping the rotunda or any hallway), and nothing may
  ever give a view into two wings at once.
- Multiplayer "ghosts" must be matched by wing, not just by position.
- Text images for signs, panels and door plaques are only drawn when the
  player is nearby: a few per frame, nearest first, starting just beyond the
  fog so they never visibly pop in.

## 4. Which links become doors

**Included:** links to main Wikipedia articles (the "main" namespace), from the
article body and from the See also section.

**Excluded:**
- Image/file pages, Help, Wikipedia:, Talk, Category, Template, Portal, and
  other non-article pages.
- Red links (articles that don't exist).
- References, citations, and external links.
- Navigation boxes at the bottom of the page.
- Edit links.

**Also handled:**
- **Redirects** are followed to the real article, and duplicate links within
  one section become a single door.
- **Disambiguation pages** are allowed as normal articles.
- Infobox links: *undecided*. Left out for now (see Open questions).
- Image captions and tables: left out for now.

## 5. Reading text

Playtesting showed that text in the 3D world is hard to read at PS1
resolution, so the screen helps:

- **Title box (automatic).** Aiming at a door or its plaque (within 8 m), a
  sign (within 12 m) or a text stand (within 4.5 m) shows its name in a box
  in the **lower-left corner**, away from the center of the view. Walls block
  the aim, so you can't name things in the next room.
- **Close-up reading (E key).** Pressing E opens a sharp 2D window with the
  full paragraph, with link words in blue. For a door, it shows the paragraph
  the link comes from, with that link highlighted.
- **E everywhere** (Milestone 6). E gives context about where you are,
  never where a door leads:

  | You aim at | The box shows | E shows |
  |---|---|---|
  | A door | Its title | The sentence where the link appears |
  | A paragraph panel | The paragraph's start | The whole paragraph |
  | A picture | Its caption | The full image, caption and credit |
  | A rotunda sign or wing board | "Wing 4", the name, "3 subsections · 6 rooms" | The counts and every subsection with its rooms |
  | A subsection sign | Its section, its name, "2 rooms" ("2 more rooms" after a "(cont.)") | The same |
  | The back door | Where it goes | The sentence in the previous article where you took the door, with that link highlighted (kept through a refresh) |
  | A portal | "Back to the rotunda" | Which doorway you come out in front of |
- In the world, stands show the start of their paragraph and door plaques
  show titles. Playtesting: players like seeing the text on the walls, even
  though it's only readable up close.
- The title box sits **just below the crosshair** (not in a corner), centered,
  and grows downward only for long titles. Ranges: doors 11 m, signs 15 m,
  text stands 6 m.
- Aiming anywhere from the bottom of a door to the top of its plaque names
  it (no gap between door and plaque).
- **Priorities:** door plaques must stay as readable as possible in 3D.
  The low resolution only lets big letters be read from afar, so plaques
  are 3.5 × 1.4 m (titles readable from ~7 m) and sit just under the
  ceiling. Doors are big to match (2.2 × 2.7 m opening). Doors side by side
  are 3.7 m apart, so plaques never touch.
  Paragraph text on the display blocks doesn't need to be: E shows it.

## 5b. Images (built)

The article's own images hang in the museum, like the text: hard to make out
from afar (PS1 resolution), clearer up close, and **E opens the full image** in
a sharp 2D window, with its caption and credit (author, license, Wikimedia
Commons). Aiming at an image shows its caption in the title box (range 9 m).

How it works now:

- **The museum should feel full of art**, even if pictures repeat.
  Playtesting showed that most articles have far fewer images than rooms
  (Mona Lisa: 20 images, 59 rooms), so:
  1. Each picture first hangs in (or as near as possible to) the room of
     the paragraph it belongs to.
  2. Every other spot is then filled with the article's other pictures,
     preferring ones not yet in that wing. Repeats within one wing (where
     they're most noticeable) happen only when the article runs out, at
     most 4 times, as far apart as possible, and never twice in one room.
- Picture spots in a room, most prominent first: beside the far doorway
  (what you see walking in), the display block's front, back and ends,
  beside the entrance, then gaps between doors on the side walls. Doors
  always come first; pictures only fill space the doors leave.
- **Center stage:** the picture at the top of the article (e.g. the Mona
  Lisa itself) stands on a tall display block in the middle of the
  rotunda, on all four sides, under the title banner.
- Images inside "multiple image" boxes are included.
- On the wall, pictures are shrunk to at most 128 pixels across, in a dark
  frame. The frame shows right away; the picture loads when you're near.
- Captions: the figure's caption, else the image's description, else its
  file name (placeholder descriptions like "See adjacent text." are skipped).
- **Borrowed pictures.** Some articles have fewer pictures than paragraphs
  (a small village, a minor person), which would leave bare walls.
  - *When:* the article has fewer distinct free pictures of its own (Commons
    only, counted after the free-picture filter) than text blocks.
  - *From where:* the main picture of other articles' doors, up to 50 doors,
    taken round-robin by wing so every wing is represented.
  - *Where they hang:* near their own door. Never on text spots, the hallway's
    first spot or the centerpiece. They come after the article's own pictures
    and before any repeats.
  - *Credit:* aiming shows the kicker "Borrowed image". E shows "Borrowed
    image" with the section, the caption "From the article X, through a door
    in this museum.", and the usual artist, license and Wikimedia Commons line.
  - *Time limit:* all borrowing work shares one 0.8 s limit, except 1.6 s for
    the first article of a page visit (the first connection is slower). That
    first article loads before any race clock runs: a race night's start
    article loads during the countdown, and solo and daily clocks start on
    the first step in. A refresh mid-race pays the longer limit once. If it
    runs out or fails, nothing is borrowed and the article's own pictures
    are unaffected.
  - *Races:* race nights borrow too, the same way as solo play.
- Only images on **Wikimedia Commons** are used (Commons only accepts free
  files), so non-free images like logos used under fair use are left out.

Background research:

- **Source.** Images come from the article's own HTML, so only images in the
  article are used. Skip tiny icons (edit pencils, flags in tables) and
  non-image media (audio, video).
- **Loading into 3D.** Wikipedia's image servers allow web pages to use their
  images as 3D textures (they send `access-control-allow-origin: *`), so this
  works directly from the browser.
- **Size and speed.** Use Wikipedia's ready-made small thumbnails (around
  250 px wide) on the walls, loaded only when near (like text), and a larger
  version (around 960 px) only when the player presses E. Wikimedia asks apps
  to use its standard thumbnail sizes, so we pick those, not custom ones.
- **Placement.** An image belongs to the paragraph it sits next to in the
  article, so it hangs in that paragraph's room, for example on the far wall
  beside the doorway.
- **Licensing.** Most images are freely licensed, but each needs credit
  (author and license), and some English Wikipedia images are "non-free"
  (logos, album covers) used under fair use. Plan: fetch each image's credit
  and license with one extra API request per article (up to 50 images per
  request), show the credit in the E window, and leave out non-free images.

## 6. Race rules

Built in Milestone 5 (design: `docs/superpowers/specs/2026-12-03-race-design.md`).

- **Same race for everyone.** The host sets up a race on their PC and pastes
  the race link into Discord. Friends open it; everyone says "go" in voice.
- **Setting up** (host only, with the race server running): type a start and
  a goal, or roll random ones with 🎲 (one side) or **Random pair** (both), at
  the chosen difficulty. Random articles come from Wikipedia's Level 4 Vital
  articles (about 10,000 well-known topics).
- **Before starting**, the setup shows the **shortest path** (door trips), the
  **number of shortest routes**, and the **difficulty**. Pairs that don't
  connect can't be started.
- **Trips:** every door you walk through counts, back door included. Portals
  don't (same article).
- **Timer:** starts on your first click into the start museum and runs until
  you reach the goal, through pauses and loading screens. It isn't shown
  while you play: only on the pause screen (Esc) and the win screen.
- **The HUD** adds one line during a race: "Goal: …". The goal door looks
  like every other door: the museum's layout is the only hint.
- **The race ends** when you walk into the goal article. A door to a redirect
  (like "Octopi" for "Octopus") counts.
- **The win screen** shows your time, your trips against the shortest
  possible, your whole route (backtracks marked ↩), and one shortest route.
- **Refreshing** the page carries on where you were: same spot, same timer.
  If the article changed and your spot no longer fits, you start in its
  rotunda. Closing the tab ends the race.
- **Difficulty** comes from the shortest path's length and how many shortest
  routes there are (fewer routes is harder). A direct door is never Extreme;
  a single route of 2 or more trips always is. The cut-offs
  (`tools/race-server/difficulty.json`) were set by measuring random pairs
  (`npm run linkmap:calibrate`).

  | Level | Shortest path | Shortest routes | Share of random pairs |
  |---|---|---|---|
  | Easy | 1 trip, or 2 trips | any, or 2+ | 20% |
  |  | 3 trips | 101+ | |
  | Medium | 3 trips | 21–100 | 29% |
  | Hard | 3 trips | 6–20 | 24% |
  |  | 4 trips | 101+ | |
  | Extreme | everything else (one route, 3 trips with 2–5 routes, longer paths) | | 27% |

  Measured on 20,000 random pairs of well-known articles (December 2026 map):
  96% are 2 or 3 trips apart, so the number of routes decides most levels.

## 7. Multiplayer (later)

- Lobbies with a shared start and goal.
- Shows each player's current article and progress.
- **Player names** (asked for 2026-12-04): a name box on the start screen.
  Names feed the two items below.
- **Players tracker** in the top-right of the HUD: every other player in the
  race, the article they're in now, and how many trips they've taken. (The
  Milestone 6 redesign keeps that corner free for it.)
- **Finish notice** in the HUD when another player finishes the race.
- Players are usually in different articles, so no complex real-time syncing is
  needed. Optional later: show other players as "ghosts" when they share an
  article.
- Needs a small server (for example, Node.js with WebSockets).

## 8. Technology

| Part | Choice |
|---|---|
| Language | JavaScript |
| 3D engine | Three.js |
| Dev server / build | Vite |
| Article data | Wikipedia public API, called from the browser |
| Hosting | GitHub Pages (public repository), published on every push to `main` |
| Race setup | A link map built from a Wikipedia dump (`tools/linkmap/`), answered by a small Node server on the host's PC (`tools/race-server/`) |
| Tests | `npm test` (Node's built-in test runner) |
| Multiplayer server | Node.js + WebSockets (decided later) |

**Wikipedia etiquette and licensing:** article text is CC BY-SA, so the game
credits Wikipedia and links to each article. Requests identify the app and are
kept reasonable (no request floods).

## 9. Milestones

1. **A walkable room.** One PS1-style room with WASD and mouse look. ✓
2. **One real article.** Fetch an article and build its rotunda and section
   wings with labeled doors. ✓ (Choose the article with `?article=` in the
   address, or the box on the start screen.)
3. **Doors work.** Walking through a door loads the linked article, with a
   transition screen, a back door, and a path log. ✓
   - **Images** in the museum (see 5b). ✓
   - Path log shown as a framed trail on the pause screen. ✓
4. **Museum build-out** (chosen 2026-12-02: richer museum before the race).
   - **Room variety by subsection size.** Pillared halls ✓ and cabinet
     rooms ✓ built. Like an art museum: small rooms for focused viewing,
     opening into big rooms for elaborate displays. A short subsection gets
     a single room, a medium one a room chain, and a long one a pillared
     hall. Every room still means one paragraph, so the structure holds.
   - **Reading rooms** for paragraphs with no links ✓, and a **HUD** with
     the current article and section ✓ (top left: the article, then
     "Rotunda" or "5. Conservation"; it replaced the section sign at the end
     of each wing's central hall).
   - **Rewards at dead ends** ✓: a portal back to the rotunda at the end of
     each room chain and pillared hall, and a window at the end of each
     central hall (see 3.1).
   - **Bright sky, skylights and warm haze** ✓ (replaced "decoration for
     blank walls": light, not objects; see 2 and 3.1).
   - **Benches along the central halls and in pillared halls** ✓ (see 3.1).
   - **Windows beside portals** ✓, **seamless floors and ceilings** ✓, and
     **one solid, warm light marble** for pillars, display blocks, frames,
     arches and skylight shafts ✓ (see 3.1).
5. **A race.** (chosen 2026-12-03; see §6)
   - **Link map** from a Wikipedia dump, following the museum's door rules,
     checked against the real museum doors ✓
   - **Race server** on the host's PC: look up, rate and randomize pairs ✓
   - **Setup screen**, HUD goal line, pause and win screens, refresh-safe ✓
   - **Game online** on GitHub Pages ✓
6. **Polish.** Full PS1 effects and sound.
   Projects, in order (chosen 2026-12-04): (1) section signs and E
   everywhere, with the small race fixes; (2) a redesign of the HUD, pause
   screen and start screen; (3) opt-in sound (the game opens muted; separate
   volumes for sound effects and music); (4) the minimap, as an experiment
   (dropped 2026-12-05, before any work: the owner decided it wasn't worth
   the clutter).
   - **Section signs and E everywhere** ✓ (see 4 and 5;
     `docs/superpowers/specs/2026-12-04-signs-and-e-design.md`)
   - **Pause, start and win screens redesign** ✓ (bigger text, the HUD kept
     on while paused, the route tracker at the top with the trip count,
     CLICK TO RESUME, the sound box (always muted at open), trips beside the
     time on the win screen, and "Back to race setup" that asks first;
     `docs/superpowers/specs/2026-12-04-pause-and-start-screens-design.md`)
   - **Opt-in sound** ✓ (opens muted; "Ethereal Relaxation" by Kevin MacLeod
     looping with a crossfade, quiet footsteps, a door whoosh, reader sounds,
     a finish chime, menu clicks and a faint room hum; sound stays on through
     "New race" and "Leave race";
     `docs/superpowers/specs/2026-12-05-sound-design.md`)
   - **Options box** ✓ (above the sound box: mouse sensitivity, field of
     view, head bob, invert mouse; remembered between visits;
     `docs/superpowers/specs/2026-12-05-options-design.md`)
   - **Give up** ✓ (on the pause screen once the race has started; asks
     first; "Better luck next time" with the goal, time, trips and route, and
     up to 3 shortest routes from where you stopped on the host's PC, or the
     race link's route from the start, labeled, online). Race links now
     carry their route scrambled, so the answer isn't readable in the
     address bar; `docs/superpowers/specs/2026-12-05-give-up-design.md`
   - **Daily race** ✓ (one pair a day for everyone, shown at the top of the
     setup screen with "Play today's race"; Mon–Tue Easy, Wed–Thu Medium,
     Fri–Sat Hard, Sun Extreme; online visitors without a race link get it
     too). The pairs live in `public/daily.json`: run `npm run daily` on the
     host's PC about once a year (it prints the last date) and push. Days
     already in the file never change.
     `docs/superpowers/specs/2026-12-07-daily-race-design.md`
   - **From playtests:**
     - **Toggle sprint** ✓: tap Shift once and keep sprinting while you move;
       stopping ends it.
   - **Small race fixes** ✓ (from the Milestone 5 final review; rare, none
     affect normal play):
     - A goal renamed on Wikipedia after the map was built can't be reached.
       Fix: at race start, look up the goal's current title and accept both.
     - Refreshing within about a second of a door returns you to the
       previous article (the save right after a trip is skipped).
     - Start and goal the same: the setup also says "These articles don't
       connect". Leave that line blank instead.
     - The race server's check that a file is inside `dist` is a prefix
       match (it would also allow a `dist-x` folder). The server only
       listens on the host's PC.
     - A hand-typed race link with the same start and goal can be started.
     - If the article fails to load while restoring a race after a refresh,
       there's no button: show "Back to race setup".
   - **Still open** (from the signs-and-E review; rare):
     - The renamed-goal lookup only runs when a race starts: a refresh in
       the first moment, or a race restored from an older save, skips it.
       Fix: look it up again when restoring a run that has none.
     - The trail saves each door's whole paragraph (pictures' details
       included). A very long race could fill the tab's storage, and saving
       would then stop without notice. Fix: keep only the paragraph's text.
     - An article that fails on the very first load (a mistyped address)
       leaves no button to go back; reloading the page is the way out.
7. **Multiplayer.** Lobbies and shared races, player names, the players
   tracker and finish notices (see 7).
   - **Part 1 ✓** (race room and online doors): the host's PC holds the room.
     A private door (8787, this PC only) and a public door (8788) that
     answers only room messages and the game's files. `npm run race-night`
     opens the public door to friends through a Cloudflare quick tunnel and
     prints the invite link. Both doors listen on 127.0.0.1 only.
   - **Part 2 ✓** (waiting room and a shared start): a friend opening the
     invite link gets a waiting room instead of the setup: a name box, the
     pair the host picked, who is in, and a "Change name" row. The host's
     setup gains a room box (invite link with Copy, the host's name, each
     player with Remove), and each pair the host gets ready is offered to
     the room. "Start race for everyone" counts every player in the room
     down 3-2-1 on the server's clock, and each race clock starts from the
     same moment. Someone who joins after Start waits for the next race.
     The room logic is in `src/room-night.js`; without a room (GitHub Pages,
     `npm run race`, `npm run dev`) the game is exactly as before, apart
     from one `./room/info` request at startup.
     - **To test on this PC (no tunnel):** run `npm run race-local`. Open
       `http://localhost:8787` as the host, and open
       `http://127.0.0.1:8788` in a second browser or a private window as a
       friend (a separate window keeps a separate name and seat).
   - **Part 3 ✓** (progress reports, tracker and notices): while a room
     race runs, the page reports each step to the room (`enter` for every
     article, `finish`, `giveup`; `src/room-client.js` sends them in order).
     The other players show in a box at the top-right, shown with the HUD
     (`Name`, then their article and trips, or Finished / Gave up), and a
     line at the bottom-right says when someone finishes or gives up. Notices
     play no sound. Snapshots keep arriving after you finish, so the box
     stays live. Solo play and a refresh restore report nothing.
   - **Part 4 ✓** (results, next race, refresh and rejoin, lost
     connection): in a race night the win screen also lists everyone in
     the race (finished in time order, then racing, gave up, left), and the
     list keeps updating. A friend's "New race" reads "Back to the waiting
     room"; the host's stays "New race". When the host presses Start for
     the next race, a friend still on the win screen (or exploring after
     "Keep exploring") reloads into its 3-2-1. A run remembers which race
     it belongs to (`run.room`, the room's start time), so a refresh
     mid-race goes through the room check
     first and steps back into the same article, still reporting; reopening
     the invite link mid-race starts again at the start museum with the
     race clock still running. Leaving through "Back to race setup" keeps
     you out of that race (noted in this tab as `wm-room-declined`, its
     start time) until the next one. Someone who joins after Start waits
     for the next race. While racing, a lost connection shows a line at
     the top of the players' corner until it comes back; on the win screen
     (where the corner is hidden) the same line shows at the top of the
     results. Without a room, a saved run
     restores as before, and solo play shows no results.
     - **To test on this PC:** run `npm run race-local`; host at
       `http://localhost:8787`, a friend at `http://127.0.0.1:8788` in a
       private window. Start a race; have the friend give up (their win
       screen lists the host as racing) and the host finish (the list
       updates). Press Start again: the friend's page reloads into the
       countdown. Refresh the friend mid-race (same article, trips still
       reach the host); close and reopen the invite link (back at the
       start museum, clock running). Stop the server: the friend's corner
       shows the lost-connection line within a few seconds.
   - **Bonus goals ✓** (2026-12-10; spec
     `docs/superpowers/specs/2026-12-10-bonus-goals-design.md`): after a
     race night race, "Keep exploring" hands you a bonus goal two doors
     from where you stand (picked in your own browser from Wikipedia
     articles, `src/bonus-goals.js`; never the host's link map). The HUD
     reads `Bonus goal: …`; reaching it plays the finish chime, counts one,
     and a notice names the next goal. If no goal can be picked, the next
     article you enter tries again. The count goes to the room in a new
     `bonus` message, `{ token, count }`: a whole number from 0 to 1000,
     same body cap and per-token limit as `finish`, taken only from a
     player in the race who finished or gave up, and only when higher than
     before (late or lower ones are ignored). Results rows and the
     players' corner add `· N bonus`. While exploring, the pause screen
     (Esc) shows the same live results list, lost-connection line
     included, and when the last racer finishes or gives up a notice says
     "Everyone's finished. Press Esc for the results." (once). Solo play,
     daily races and race links are unchanged. A refresh while exploring
     still lands in solo explore and leaves the night (bonus play ends;
     the count already sent stays on the results).
   - **Routes on the results ✓** (2026-12-11; spec
     `docs/superpowers/specs/2026-12-11-race-routes-design.md`): on the
     race night results (win screen, and the pause screen while exploring),
     a player who finished or gave up has a clickable name that opens their
     whole route, every room in order, wrong turns and backtracking
     included (`Octopus → Mollusca → …`). The host's PC records it from
     the `enter` messages it already gets (no new message; a title equal
     to the last one is a retry and is added once), stops at finishing or
     giving up, and sends it only once that player is done. At most 300
     rooms and 3000 characters are kept (so long titles cannot make every
     snapshot huge; titles with lone surrogates are refused); past that the route ends `… and N more`. Open
     routes stay open when the list updates.

## 10. Open questions

- Are infobox links included? (Currently: no.)
- Should different articles use different aisle layouts (see 3.3)?
- Big wings (e.g. "United States > History") have dozens of aisles. Is that
  fun to explore, or too much walking?
- Should redirect links (e.g. "Octopi") show the real article's title on the
  door plaque? Needs one extra Wikipedia request per article.
- Should short paragraphs share a room (one on each side of the display
  block)? Fewer, fuller rooms, and more pictures per room.

## How to run a race

You need: this project on your PC, the link map built once, and the race
server running while you set up races. Friends only need the race link.

**Once (a few hours, mostly unattended):** in PowerShell, in the project
folder, run these one after the other:

```powershell
npm run linkmap:download
```

```powershell
npm run linkmap:build
```

The first downloads Wikipedia (about 27 GB, into a `wiki-museum-data` folder
in your user folder). The second turns it into the link map and checks it
against the museum's real doors.

**Each time you play:**

```powershell
npm run race
```

Wait for "Race server ready", then open http://localhost:8787. Set up a race,
press **Copy race link**, and paste it into Discord. Everyone (you too) opens
the link, and someone says "go".

**Now and then** (every few months), rebuild the map so it matches today's
Wikipedia: run `npm run linkmap:download`, then
`npm run linkmap:build -- --force-links`. To re-measure difficulty after a
rebuild: `npm run linkmap:calibrate`.

**Race night (friends play online):** install cloudflared once, in
PowerShell:

```powershell
winget install --id Cloudflare.cloudflared
```

Then open a new PowerShell window in the project folder and run:

```powershell
npm run race-night
```

Wait for "Invite link: https://….trycloudflare.com" and send that link to
your friends. Use http://localhost:8787 yourself, as with `npm run race`. The
link changes each night. If cloudflared stops, friends can no longer connect;
press Ctrl+C and start again. Ctrl+C also stops the tunnel.

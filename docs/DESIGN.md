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
  - Thick distance fog. This is both authentic and practical: it hides how far
    the player can see.
- First-person view. **WASD** to move, **mouse** to look (browser Pointer Lock).
  Shift to sprint.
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

- **Rotunda (main area).** Where you arrive. The article title hangs in the
  middle. Each section of the article is a **numbered, labeled doorway** around
  the walls ("1. Introduction", "2. History", ...), in reading order from left
  to right, so you can see the sections at a glance and pick one.
- **Section wings.** One wing per top-level section, including the
  Introduction (the article's lead). Each wing has its own wall color. A
  corridor leads to a central hall, and **each subsection is its own side
  aisle**, with its name over the entrance. Aisles alternate left and right in
  article order. A very long subsection continues in a "(cont.)" aisle.
- **Inside an aisle.** Each paragraph is shown as text panels on a wall,
  followed immediately by **the doors for the links in that paragraph**. Each
  door has a plaque with its destination's title. Paragraphs alternate between
  the two walls as you walk down the aisle.
- **"See also" wing.** If the article has a See also section, it's its own wing
  with gold walls. This is especially useful for short articles with few links.
- **Order follows reading order.** Doors appear next to the text they come from,
  so a door's location matches where the link is in the article.

### 3.2 Small articles

Short articles use the same structure, with fewer wings and aisles. The
rotunda always has at least 6 sides; unused sides are plain walls.

### 3.3 Labyrinth and loading

- Only **one article is loaded at a time**. Walking through a door unloads the
  current museum and builds the next one.
- A short **transition corridor** (or elevator) behind each door hides the
  time it takes to fetch and build the next article.
- **Only one wing exists at a time.** Wings are allowed to overlap in space.
  Walking into a wing's corridor makes that wing the real one and removes the
  previous one. The corridors are longer than the fog distance, so the swap is
  never visible. This keeps huge articles (like "United States") light: about
  3 ms per frame in testing.
- Text images for signs, panels and door plaques are only drawn when the
  player is nearby.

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

- **Text on the walls.** Section text appears on wall panels, and every door
  has a plaque with the destination article's title. In testing, a full panel
  is readable from about 2 m away; titles and signs are readable from farther.
- **Close-up reading (E key).** Looking at a panel, sign or door shows a
  "[E] Read" hint. Pressing E opens a sharp 2D window with the full text, with
  link words shown in blue. For a door, it shows the paragraph the link comes
  from, with that link highlighted.

## 6. Race rules

- Everyone gets the same start and goal article.
- A timer and a path log (the list of articles you visited).
- The race ends when a player walks into the goal article.
- Start/goal pairs are chosen so a path is known to exist.
- End screen shows each player's path, so people can compare routes.

## 7. Multiplayer (later)

- Lobbies with a shared start and goal.
- Shows each player's current article and progress.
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
| Hosting (single-player) | Static hosting, such as GitHub Pages |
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
   transition corridor. ← *next*
4. **A race.** Start and goal, timer, path log, win screen.
5. **Polish.** Full PS1 effects, sound, an article map.
6. **Multiplayer.** Lobbies and shared races.

## 10. Open questions

- Are infobox links included? (Currently: no.)
- Should there be any map or "directory" to help orient players in big articles?
- Big wings (e.g. "United States > History") have dozens of aisles. Is that
  fun to explore, or too much walking?
- Should redirect links (e.g. "Octopi") show the real article's title on the
  door plaque? Needs one extra Wikipedia request per article.

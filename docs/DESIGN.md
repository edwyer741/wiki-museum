# Wiki Museum — Design Document

*Working title. Last updated 2026-12-01.*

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

### 3.1 Structure

```
            [ Section wing: History ]   [ Section wing: Geography ]
                         \                   /
   entrance ──► [ Atrium / lobby: title, intro, wing signs ] ──► [ See also wing ]
                         /                   \
            [ Section wing: Culture ]   [ Section wing: Economy ]
```

- **Atrium (main hall).** Where you arrive. Shows the article title and the
  intro (lead) paragraph. Links in the intro are doors in the atrium. Every
  section of the article has a **clearly labeled entrance** off the atrium, so
  you can see all the sections at a glance and pick one.
- **Section wings.** One wing per top-level section of the article. Inside, the
  section's text is shown on the walls, and **the links from that section are
  doors in that wing**, in the order they appear in the text.
  Subsections can become smaller rooms within the wing.
- **"See also" wing.** If the article has a See also section, its links get
  their own wing. This is especially useful for short articles with few links.
- **Order follows reading order.** Doors appear next to the text they come from,
  so a door's location matches where the link is in the article.

### 3.2 Small articles

Short articles may skip wings and put everything in the atrium, if that plays
better. To be decided by playtesting (see Open questions).

### 3.3 Labyrinth and loading

- Only **one article is loaded at a time**. Walking through a door unloads the
  current museum and builds the next one.
- A short **transition corridor** (or elevator) behind each door hides the
  time it takes to fetch and build the next article.
- Corridors are winding, so large museums can hide rooms the player can't see,
  which keeps performance smooth.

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
- Infobox links: *undecided* (see Open questions).

## 5. Reading text

- **First approach: text on the walls.** Section text appears on wall panels,
  and every door has a clear plaque with the destination article's title.
- **Fallback:** if wall text is hard to read at PS1 resolution, looking at a
  plaque or panel opens a sharp 2D overlay with the text.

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

1. **A walkable room.** One PS1-style room with WASD and mouse look. ← *current*
2. **One real article.** Fetch an article and build its atrium and section
   wings with labeled doors.
3. **Doors work.** Walking through a door loads the linked article, with a
   transition corridor.
4. **A race.** Start and goal, timer, path log, win screen.
5. **Polish.** Full PS1 effects, sound, an article map.
6. **Multiplayer.** Lobbies and shared races.

## 10. Open questions

- Should small articles use wings, or put everything in the atrium?
- Are infobox links included?
- Is wall text readable enough, or do we switch to the 2D overlay?
- Should there be any map or "directory" to help orient players in big articles?

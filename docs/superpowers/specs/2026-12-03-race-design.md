# Milestone 5: The Race — Design

*2026-12-03. Approved approach: our own Wikipedia link map, run on the host's PC.*

## Intent

Wiki Museum is for the user and their friends to play while hanging out in
Discord voice chat. Nobody outside that group needs to be designed for.

A race should be **laid back**: something you can play while chatting.
**Attention should pay off.** The museum's layout (sections become wings,
paragraphs become rooms) lets a player in "Camera" looking for "Nikon" reason
about which way to turn. That reasoning is the only hint the game gives.

The race must feel **pure**: race from one article to another, and nothing
else.

## Goals

- Five ways to set up a race:
  - two chosen articles;
  - a random pair;
  - a chosen start with a random goal;
  - a random start with a chosen goal;
  - a race link from a friend.
- Before the race, show the **shortest path** (how many door trips) and the
  **number of shortest routes**, with a **difficulty** (Easy, Medium, Hard,
  Extreme) worked out from both.
- Randomized articles are **sure to connect** to the other article, and match
  the chosen difficulty.
- At the end, compare the player's route with the shortest possible one.
- Friends race at the same time by opening the same race link. They compare
  times and routes out loud in voice chat.

## Non-goals (for now)

- Live multiplayer, lobbies and seeing friends' progress. That's Milestone 7.
- An online server. The link map runs only on the host's PC.
- Autocomplete while typing article titles.

## Anti-goals (a failure even if it works)

- Power-ups, hints, speed boosts, or anything that points toward the goal.
- A goal door that looks different from other doors.
- A cluttered HUD or museum. During play the HUD gains one line only: the
  goal.
- A visible ticking clock pressuring players while they chat.
- Showing a "shortest path" that can't actually be walked in our museum.
  (Small differences from article edits since the dump are acceptable.)
- Race code inside the museum-building files (`museum.js`, `geometry.js`,
  `textures.js`). The user must stay free to change the museum's look and
  structure without breaking the race.

## Constraints

- The user has almost no coding experience. They run things by pasting one
  command into PowerShell. Every step they run needs exact instructions.
- The host's PC runs Windows 11, with 32 GB RAM, 16 threads, about 150 GB
  free disk space, and Node 26. 7-Zip is installed at
  `C:\Program Files\7-Zip\7z.exe`, which isn't on the PATH. Python isn't
  installed.
- The game is a Vite and Three.js browser app. It talks to Wikipedia only
  through the public API. It will be hosted as static files on GitHub Pages
  (public repository, chosen 2026-12-03).
- Wikipedia etiquette: identify the app, and don't flood requests. The link
  map is built from the public dump, not by crawling the API.
- Wikipedia text is CC BY-SA. The game keeps crediting Wikipedia.

## Approaches considered

1. **Live search through the Wikipedia API from the browser.** No server,
   always current. But each check is roughly 10 to 30 seconds and hundreds of
   requests, rerolling is slow, route counts are only approximate, and
   Wikipedia's link list includes navigation-box links that aren't doors.
2. **The Six Degrees of Wikipedia site's server.** It isn't built for other
   apps and could disappear. It has the same navigation-box problem.
   Rejected.
3. **Our own link map from a Wikipedia dump (chosen).** Exact shortest paths
   and route counts in a fraction of a second, so rerolls feel instant. It
   filters links to match our doors. It costs a one-time build of a few hours
   and needs a small local server. Milestone 7 needs a server anyway, and
   this one can move online later with the same code.

**Where it runs (chosen): only on the host's PC.** The host sets up races and
pastes the race link into Discord. Friends need nothing but the link.

## Design

### Part 1: Building the link map (`tools/linkmap/`, run once, then occasionally)

A Node script (no Python) that the user starts with one command. It should
take a few hours unattended.

1. **Download** the latest `enwiki-latest-pages-articles-multistream.xml.bz2`
   (about 25 GB) from dumps.wikimedia.org into a data folder outside the
   repository. The download must be able to resume if interrupted.
2. **Decompress** by piping through 7-Zip (`7z e -so`) or a parallel bzip2
   method, then stream-parse the XML. Never write the full uncompressed file
   (over 100 GB) to disk.
3. **Keep main-namespace pages only** (`<ns>0</ns>`). Record redirect pages
   as a redirect table, and resolve chains. Disambiguation pages are normal
   articles: they become museums in the game.
4. **Pull door links from each article's wikitext,** copying what `wiki.js`
   turns into doors:
   - Keep `[[links]]` that are in paragraphs, lists, block quotes and
     definition lists, including links inside inline templates in that text
     (for example `{{nowrap|[[Paris]]}}`).
   - Treat the hatnote templates (`Main`, `See also`, `Further`, `Details`
     and their common aliases) as links to their arguments.
   - Leave out:
     - links inside block templates, such as infoboxes, navigation boxes,
       sidebars and message boxes;
     - `<ref>` content, comments and `<nowiki>`;
     - tables (`{| … |}`), galleries, and `[[File:…]]` and `[[Image:…]]`
       embeds, captions included;
     - any section that `wiki.js` skips as a reference section (same word
       list: References, Notes, External links, Further reading and so on).
   - Clean up the same way `linkTarget()` does:
     - drop namespace links and interwiki links;
     - strip `#anchors`;
     - turn underscores into spaces;
     - capitalize the first letter;
     - decode HTML entities.
   - Then resolve redirects, drop links to pages that don't exist, drop self
     links, and remove duplicates.
5. **Vital articles.** Fetch Wikipedia's Level 4 Vital articles list (about
   10,000 titles, from the `Wikipedia:Vital articles/Level/4/…` pages) through
   the API. Resolve each title to a map ID.
6. **Write compact binary files:**
   - all titles;
   - outgoing links (offsets plus targets);
   - incoming links (the reverse);
   - the redirect table, for looking up titles;
   - the list of Vital article IDs;
   - a small `info.json` (dump date, counts).
7. **Check the map against the real game.** For about 200 random Vital
   articles, parse the live article with the game's own `wiki.js` rules (in
   Node, with a DOM library) and compare its door set with the map's links.
   Print how well they match. Target: at least 95% each way. If it falls
   short, adjust the wikitext rules before trusting the map.

The map is a snapshot of the dump date. Articles change, so occasionally a
door differs from the map. Rebuilding the map (rerunning the script) is the
fix. The setup screen shows the map's date.

### Part 2: The race server (`tools/race-server/`, run on the host's PC)

A small Node web server started with one command (for example
`npm run race-server`).

- At start-up it loads the map into memory (typed arrays, about 2 GB) and
  prints when it's ready.
- It also **serves the built game** on the same address (for example
  `http://localhost:8787`). The host plays there, so the game and the server
  share one origin, with no cross-site browser rules to work around.
- It answers:
  - **Look up a title:** typed text in, the canonical article title out.
    Handles redirects ("Octopi" becomes "Octopus") and first-letter case.
    "Not found" if there's no such article.
  - **Rate a pair:** start and goal in. Out: connected or not, shortest path
    length (door trips), number of shortest routes, difficulty, and one
    example shortest route (list of titles).
  - **Random pick:** a difficulty plus optionally a fixed start or a fixed
    goal in. Random side(s) come from the Vital articles. It retries random
    candidates until one is connected and matches the difficulty, gives up
    after about 2 seconds, and returns the closest match it found. Returns
    the same fields as "rate a pair".
- **Search:** a bidirectional breadth-first search (forward from the start
  over outgoing links, backward from the goal over incoming links) for the
  length. Route counting is done by counting paths layer by layer. Counts
  are capped (for example "10,000+") so they never overflow.

### Part 3: Difficulty

Difficulty comes from **shortest length** (L) and **number of shortest
routes** (N). Fewer routes means harder, and so does a longer path. A goal
reachable by only a handful of routes is Extreme at any length.

The cut-offs are **set from data, not guessed:**

1. Rate about 20,000 random Vital-to-Vital pairs and look at the spread of L
   and N.
2. Choose cut-offs so the four levels feel clearly different, roughly a
   quarter of random pairs each. Starting idea: Easy is 1 to 3 trips with
   many routes, and Extreme is very few routes or 6+ trips.
3. Write the final rule and numbers into `docs/DESIGN.md`. The user tunes
   them after trying real races.

For half-random setups, the difficulty filter applies to the pair as rated.
If the chosen article has no partner at that difficulty, say so and show the
closest one.

### Part 4: Race setup screen (the start screen)

The start screen becomes the race setup. In text:

```
WIKI MUSEUM

Start  [ Camera          ] [🎲]
Goal   [ Nikon           ] [🎲]
Difficulty  ( Easy | Medium | Hard | Extreme )   [Random pair]

Shortest path: 2 trips · 14 routes · Easy
Link map from Nov 2026

[ START RACE ]   [ Copy race link ]
```

- Typing a title and leaving the field (or pressing Enter) looks it up and
  replaces it with the canonical title, or shows "No article called …".
- 🎲 randomizes just that field, at the selected difficulty, keeping the
  other one. **Random pair** randomizes both. Players can reroll as often as
  they like before starting.
- The stats line updates whenever both fields hold valid articles. Chosen
  pairs show their own difficulty as a preview, whatever the selector says.
  If the articles don't connect: "These articles don't connect", and Start
  race stays disabled.
- **Copy race link** copies a link to the online game (GitHub Pages, Part 6)
  with the start, the goal and the stats, for example
  `https://edwyer741.github.io/wiki-museum/?start=Camera&goal=Nikon&trips=2&routes=14&level=easy&route=Camera|Nikon`.
  The host can open the same link too.
- **Opening a race link** (friends' PCs, no server needed) shows the setup
  screen already filled in and locked: the start, the goal, the stats line
  and Start race.
- **No server running** and no race link: the screen says the race setup
  needs the link map running on the host's PC, and that friends should open
  the host's race link.
- The existing "Visit another article" box goes away. Free exploring stays
  available only through the address bar (`?article=Tea`), for testing.
- The existing controls hint and Wikipedia credit stay.

### Part 5: Racing

- **The timer** starts on the first click into the start museum. It runs
  until the goal is reached, through pauses and loading screens, like a real
  wiki race.
- **The HUD** keeps the article and section and adds one line: "Goal: Nikon".
  No timer on screen during play.
- **The pause screen** (Esc) shows the elapsed time, the goal and the path so
  far, plus "Back to race setup", which ends the race.
- **Trips:** every door you walk through counts as a trip, back door
  included. Portals don't count, because they stay in the same article. The
  path log records every trip in order, backtracking included. Today going
  back removes the last entry; in a race it adds the article again.
- **The finish** comes when an article loads whose real title (after
  redirects) matches the goal's canonical title. A door labelled with a
  redirect to the goal counts.
- **The win screen** shows:
  - the time;
  - "Your route: 7 trips · Shortest possible: 4";
  - the player's full route;
  - one shortest route;
  - "New race" (back to setup) and "Keep exploring" (stay in the goal museum;
    the race is over).
- **Refreshing mid-race** carries on where you were. The game saves the race
  (start, goal, stats, start time, trips, path log) and your spot (article,
  position, facing) in the browser tab's session storage. It saves about once
  a second and again just before the page unloads.
  - After a refresh, it rebuilds the same article's museum and puts you back
    on your spot.
  - If that spot is no longer valid (inside a wall or outside the museum,
    because the article was edited and the layout changed), you start in that
    article's rotunda instead.
  - The back door, the timer and the trip count carry on as before. The
    timer counts the time spent refreshing.
  - Closing the tab ends the race. Session storage belongs to one tab.
  - Free exploring (`?article=…`) gets the same treatment: a refresh puts you
    back on your spot.

### Part 6: Putting the game online (GitHub Pages)

Friends need the game in their own browsers for a race link to work.

- The user makes the GitHub repository public. They do this themselves on
  GitHub, with step-by-step instructions. Commit author details in the
  history become public too; mention this before they do it.
- A GitHub Actions workflow builds the game and publishes it to GitHub Pages
  on every push to `main`. Pushing from GitHub Desktop is all it takes to
  update the online game.
- Vite's base path must work both at `/wiki-museum/` on GitHub Pages and at
  the root of the race server (a relative base, `./`, does both).
- The user turns on Pages (source: GitHub Actions) in the repository
  settings, with instructions.

### Where the code goes

- **Game:** a new `src/race.js` (race state, timer, trips, finish check,
  saving and restoring after a refresh), plus
  changes to `src/main.js`, `index.html` and `src/style.css` for the setup
  screen, the HUD line, the pause screen and the win screen.
  `museum.js`, `geometry.js` and `textures.js` are not touched. If a race
  feature ever seems to need them, stop and raise it with the user.
- **Tools:** `tools/linkmap/` and `tools/race-server/`, plain Node, with
  `npm run` commands added to `package.json`. Map data lives outside the
  repository (git must never pick up gigabytes). Any new packages are dev
  dependencies only: the game shipped to browsers gains none.
- **Docs:** update `docs/DESIGN.md` §6 (race rules), §9 (milestones) and
  §8 (technology). Add a short "How to run a race" section for the user.

## Left to the builder

- The exact binary file layout, the XML parser, and how parsing is spread
  across threads.
- The server's routes, port and response format.
- The exact wikitext rules for edge cases, as long as the check in step 7
  passes.
- The visual styling of the setup and win screens, within the existing
  start-screen look.
- Error messages and loading indicators.

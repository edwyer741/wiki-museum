# Daily race (Milestone 6 addition)

Design agreed with the owner on 2026-12-07.

## Why

A starting point for the owner and their friends (owner's words). Opening the
game should always offer a fresh race: something to play right away, or a
jumping off point for making your own race.

It also fills a gap online. A visitor to https://edwyer741.github.io/wiki-museum/
without a race link sees only "Race setup needs the link map running on the
host's PC", because random pairs are picked by the race server on the host's
PC. With a daily race, that visitor has something to play.

## What the player sees

On the race setup screen (the start screen), above the Start and Goal rows
(owner's call: viewable on the start screen):

```
            WIKI MUSEUM
   ┌─ Today's race · Wednesday · Medium ─┐
   │  Octopus  →  Great Wall of China     │
   │          [ Play today's race ]       │
   └──────────────────────────────────────┘
   Start [____________]  Goal [____________]
   ...the usual setup...
```

- The box names the weekday and the difficulty, then the start and goal.
- **Play today's race** starts the race at once, exactly as Start race does
  with that pair (the address bar becomes its race link, so a refresh keeps
  the race going, and give up, results and Keep exploring all work as today).
- Everyone sees the same pair for the same date: on the host's PC and online.
- **Host's PC:** the rest of the setup stays below the box, unchanged, for
  making your own race.
- **Online, no race link:** the box shows, and the old note becomes a shorter
  line under it saying that making your own race needs the host's PC (wording
  is the builder's).
- **Online, with a race link:** the box shows above the friend's race, which
  stays filled in as today.
- If there is no pair for today (the file ran out, or it failed to load), the
  box is hidden and the screen looks exactly as it does now.

## Difficulty through the week

Like the NYT crossword, it gets harder as the week goes on (owner approved):

| Mon | Tue | Wed | Thu | Fri | Sat | Sun |
|---|---|---|---|---|---|---|
| Easy | Easy | Medium | Medium | Hard | Hard | Extreme |

Levels are the existing four from `tools/race-server/difficulty.js`
(`classify`, cut-offs in `difficulty.json`).

## How the pairs are made

The website can't pick or rate pairs by itself (that needs the link map), so
**pairs are picked ahead of time on the host's PC** and saved in a file in the
project, which the owner pushes.

- A new command, **`npm run daily`**, loads the link map and fills
  `public/daily.json` with one pair per day, from today through 365 days ahead.
- Picking reuses `pickRandom` from `tools/race-server/random.js` with that
  day's level (random Vital articles on both sides, as the setup's Random pair
  does). Only exact matches for the level are kept; it retries until it gets
  one.
- **Days already in the file are never changed**, so a day that's been pushed
  stays the same for everyone. Running it again only adds days at the end
  (and drops days before today, to keep the file small).
- No article is used twice anywhere in the file, so pairs feel fresh.
- Each day stores what a race link carries: start, goal, trips, routes, level,
  and one shortest route **scrambled the same way as the race link's `w=`**,
  so reading the file doesn't hand out the answer at a glance. (The route is
  what give up shows when the race server isn't there.)
- The command prints the last date in the file, so the owner knows when to
  run it again (about once a year).
- Files in `public/` are copied into the built site, so pushing puts the
  pairs online (the existing GitHub Pages workflow), and `npm run race`
  serves them on the host's PC.

## "Today"

Each player's own clock decides the date (owner approved), so the race changes
at their local midnight. Friends in the same time zone share the pair.

## Not doing (owner's earlier calls)

- No streaks, scores, "already played" marks or personal bests.
- No share button.
- No calendar or past days to pick from.

## Left to the builder

- The file's exact shape, and how the game reads it (fetched at start-up,
  `cache: 'no-store'`, with a short wait like `findServer`).
- The box's styling: the 2D screens' dark brown and gold.
- Wording of the box and the "needs the host's PC" line.
- How long the command may spend looking for an exact match per day before
  giving up with an error.

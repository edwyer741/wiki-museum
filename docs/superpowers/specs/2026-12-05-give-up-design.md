# Give up (Milestone 6 addition)

Design agreed with the owner on 2026-12-05.

## Why

A player who can't find the goal needs a way to end the race and still see
the results. Today a race only ends at the goal; the only way out is "Back to
race setup", which throws the race away. This matters most once multiplayer
arrives (Milestone 7): if one player out of three can't find the goal, giving
up lets them reach the end results screen anyway. Seeing a few shortest
routes from where they got stuck also teaches them something.

While looking for ways races get "skipped", we found one leak to close in the
same work: **the race link in the address bar spells out a shortest route**
(`route=Tea|Sri Lanka|Coffee`), so the answer is visible at a glance.

## What the player sees

1. **A "Give up" button** on the pause screen, beside "Back to race setup".
2. Pressing it **asks first**, in the same box "Back to race setup" uses:
   title "Give up?", one line saying the race ends here, and two buttons,
   "Give up" and "Keep racing" (Esc also keeps racing).
3. Confirming opens the **results screen** (today's win screen) with:
   - **"Better luck next time"** in large type where the goal's name is on
     the win screen (owner's words), with **"Goal: Coffee"** on its own small
     line under it (owner's choice). The win screen's small "You made it to"
     line isn't shown.
   - The **number of trips** made (owner's ask), and the time, as on the win
     screen (Claude's proposal, not objected to: the same stats a winner
     sees, so they can be compared in multiplayer).
   - "Your route": the route so far, as on the win screen.
   - **Shortest routes:**
     - **When the race server is there (the host's PC):** up to 3 different
       shortest routes **from the article you gave up in** to the goal,
       headed so it's clear where they start, with how many trips that is.
     - **Online (no server):** the one shortest route the race link carries,
       **from the race's start**, labeled as being from the start (owner's
       choice), so nobody mistakes it for a route from where they stopped.
   - The same buttons: "New race" and "Keep exploring". Keep exploring after
     giving up leaves you in the article where you stopped, free to wander,
     with the race over.
4. **No finish chime** when giving up (the chime is for reaching the goal).
5. A refresh after giving up shows the same give-up results (the game is
   refresh-safe today: a finished race shows its results again).

**The race link** no longer shows the route in readable form. It carries a
scrambled version instead; the game unscrambles it for the results screen.
Race links already shared (with `route=`) keep working.

## Goals, non-goals, anti-goals

- Goals: give up from the pause screen, with a confirmation; a give-up
  results screen with trips, time, route, and shortest routes from where you
  stopped (or from the start, labeled, online); the route hidden from the
  address bar.
- Non-goals: multiplayer behavior (lobbies, other players' results: M7);
  giving up before the race has started; hints during a race; stopping
  players from decoding the scrambled route or using Wikipedia in another
  tab (honor system).
- Anti-goals:
  - Giving up by accident (one stray click must not end a race).
  - Showing any shortest route before the player has given up or won.
  - A readable route anywhere on screen or in the address bar during a race.
  - Breaking race links friends already have.
  - Making the win screen (reaching the goal) look or behave differently.

## Constraints

- Race logic stays out of museum.js, geometry.js and textures.js.
- The online game has no server: everything shown online must come from the
  race link.
- The race server only listens on the host's PC (127.0.0.1).
- The link map is several gigabytes: routes can only be worked out on the
  server, never in the browser.
- Sign/screen style: dark brown and gold, as the rest of the 2D screens.
- The menu click plays for the new buttons, like every screen button.

## Approaches

**Shortest routes from where you gave up**
1. **(Chosen)** Teach the race server to return up to 3 different shortest
   routes. Its search already finds every place where the search from the
   start meets the search from the goal (search.js `ratePair`, which counts
   all shortest routes); it keeps only one meeting point today. Keeping up to
   3 different meeting points gives up to 3 different routes.
2. Ask the existing rating question from the current article: no server
   change, but only ever one route.
3. Work routes out in the browser: impossible, the map is several gigabytes.

**Hiding the route in the race link**
1. **(Chosen)** Scramble it: the link carries an encoded form of the route,
   which the game decodes. Nobody reads the answer by accident; a determined
   player could decode it (accepted: honor system).
2. Leave the route out and ask the server at the end: airtight, but online
   friends (no server) would lose the shortest route on their results
   screen.

**Confirmation box:** reuse the "Leave this race?" box (its buttons and Esc
handling), with its title, line and confirm button text set per use.

## Calls Claude made (not the owner's)

- **"Give up" shows only once the race clock has started.** Before that,
  "Back to race setup" already covers leaving.
- **When the server is there but can't give routes from where you stopped**
  (the article is newer than the link map or renamed, the map has no path
  from it, or the request fails): show the same thing as online, the route
  from the start that the race link carries, labeled as being from the
  start. This follows the owner's online choice, and the label means it is
  never mistaken for a route from where you stopped.
- The server is looked for again at give-up time (as the setup does), not
  assumed from earlier.
- Old `route=` links are rewritten to the scrambled form the first time the
  game updates the address bar (it already rewrites the race link there).

## What's left to the builder

- The server interface for several routes (a new parameter on `/api/rate`
  or a new endpoint), and the exact rule for "different" routes, as long as
  the routes shown are all shortest and not identical.
- The scrambling scheme and its parameter name (any reversible encoding that
  doesn't show titles; must survive URL encoding).
- When to ask the server for the routes (on giving up is natural), what to
  show while waiting, and that the answer is saved with the race so a
  refresh doesn't need the server again.
- How the give-up state is saved in the run.

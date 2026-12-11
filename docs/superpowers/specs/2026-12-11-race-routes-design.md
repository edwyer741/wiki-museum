# Other players' routes on the race results (design)

Size: a small change. Approved approach: click a name to open that player's route.

## Why

After a race night, players want to compare paths and laugh at the detours.
So a route shows every step, wrong turns and backtracking included, never a
tidied-up version.

## What the player sees

Both race-night results lists work the same way: the win screen, and the
pause screen's results after you press "Keep exploring" (after winning or
giving up). On either, a player who has finished or given up has a
clickable name. Clicking a name on the pause screen opens the route and
never resumes the game; the pause list scrolls if open routes make it long. Clicking it opens their route
under the row; clicking again closes it. Several can be open at once.

```
1.  Sam          2:41 · 6 doors
2.  You          3:05 · 9 doors   ▸
      Octopus → Mollusca → Snail → Mollusca → Squid → Cephalopod
–   Alex         gave up · 14 doors
```

- Players still racing have no route to open: a route mid-race would point
  at the goal.
- Your own row opens too.
- Open routes stay open when the list updates live (someone else finishing).

## How it works

- **Recorded on the host's PC, from messages it already gets.** Every room a
  player walks into already sends an `enter` message with the article title.
  The room adds each title to that player's route while they are racing. No
  new message type, no change to what friends' games send, no change to the
  message checks.
- **Frozen at the end.** `enter` already does nothing once a player has
  finished or given up, so bonus-goal exploring never lands in the route.
- **Cleared for each new race**, with the rest of a player's progress.
- **Only sent once a player is done.** The room's snapshot carries a
  player's route only when they have finished or given up (also after they
  leave, if they were done first).
- Text goes on screen through `textContent` only, like every other player
  text.

## Calls I made (correct any)

- **Length cap: 300 rooms per route.** Every snapshot goes to every player
  on every change, so a huge route would slow the room. Past 300, the route
  shows the first 300 and then "… and N more".
- **Arrows, wrapped text.** The route is one line of titles joined by " → "
  that wraps, in the screens' dark brown and gold.
- **Rows are buttons**, so they work by keyboard too; the pause screen's
  "click to resume" already ignores the results box.

## Non-goals

- Shortest-route comparisons or "best route" markings.
- Showing routes in the players corner during the race.
- Saving routes after the race night ends.

## Constraints

- Race logic stays out of museum.js, geometry.js and textures.js.
- No new way for friends to send data to the host's PC.

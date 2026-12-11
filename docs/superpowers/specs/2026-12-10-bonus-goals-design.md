# Bonus goals and results while exploring — design

Date: 2026-12-10. Follows Milestone 7 (race nights, docs/superpowers/specs/2026-12-09-multiplayer-design.md); every rule of that spec still holds, above all its top rule: if a feature can't be made safe for the host's PC, it is dropped.

## Why

On a race night, whoever finishes or gives up first has nothing to do while the others race. Keep exploring lets them wander, but with no aim. The owner wants them handed **bonus goals**: small extra targets that start from where they stand and keep coming, so the wait is a little game of its own. The count shows on the results as an extra stat.

It came out of the owner's first real race night, which also turned up a bug: the host finished, pressed Keep exploring, and never saw the results with their friend's finish. Keep exploring closes the win screen for good, and the results live only there. This design fixes that too: the results are one Esc away while exploring.

## Goals

- After a race night race, pressing **Keep exploring** gives you a bonus goal two doors from the article you're in. Reaching it gives you the next one, from there, without end.
- Your bonus count reaches everyone's results: `1. Sam · 4:12 · 3 trips · 2 bonus`.
- While exploring after a race night race, the **pause screen (Esc)** shows the same live results list as the win screen.
- When the last racer finishes or gives up, explorers get a notice: **"Everyone's finished. Press Esc for the results."**

## Non-goals

- Bonus goals in solo play, daily races or race links. Keep exploring there works as today. (Owner's request was about race nights; it can spread later.)
- Bonus goals deciding anything: no ranking by bonus, no prizes. The race order is untouched.
- A clock or route for bonus goals. Only the count is kept.
- Picking goals with the host's link map.

## Anti-goals (a failure even if it works)

- **Any new risk to the host's PC.** The one new message is a single small number, checked like every other message.
- Pulling someone out of the museum: the results never pop up on their own while you explore; the notice only tells you they're ready.
- Bonus play slowing anything for the racers still racing.
- Player text reaching the page as HTML (all of it goes in as plain text, as today).

## Constraints

- Friends' pages can't use the host's link map, and must not gain a new way into the host's PC. So goals are picked in each player's own browser from Wikipedia articles, the same ones the game already loads.
- Race logic stays out of museum.js, geometry.js and textures.js.
- 2D screens keep the dark brown and gold look; notices match the existing finish / give-up notices.
- The next race still reloads everyone (Part 4); bonus play simply ends there.

## Approaches considered

**How the count reaches the others**
1. **A new "bonus" message carrying only a number (chosen).** As small and checkable as `finish`.
2. Reuse the `enter` message and let the server count bonus goals itself. Rejected: teaches the server what a bonus goal is and complicates a message friends send constantly.
3. Keep bonus goals private. Rejected by the owner: they want the count on the results.

**How the next goal is picked**
1. **Two doors away (chosen).** Pick one of the current article's doors, load that article, pick one of its doors. Always reachable, never visible from where you stand, no host data.
2. A random article anywhere. Rejected: often hopelessly far.
3. The host's link map. Rejected: a new way into the host's PC.

**Getting back to the results while exploring** (owner chose 3)
1. Results on the pause screen only.
2. Pop the win screen back up when the last racer finishes. Rejected: interrupts exploring.
3. **Results on the pause screen, plus an "Everyone's finished" notice (chosen).**

## The design

### Bonus goals (in the player's browser)

- **When:** only on a race night page whose race run has ended (finished or gave up) and the player pressed Keep exploring. Solo play is unchanged.
- **Picking a goal from article A:**
  1. Take A's doors (the article links the museum already builds doors from), in random order.
  2. For the first door B: load B (through the game's existing article loader and cache) and take B's doors.
  3. The goal is a random door of B that isn't A, isn't one of A's doors, and isn't B. Try further doors of A if B has none, or fails to load.
  4. If nothing two doors away works after a few tries, the goal is one of A's own doors (one away). If A has no doors, no goal is shown, and the next article you enter tries again.
  - Picking runs in the background while you walk; the HUD reads "Bonus goal: …" until it's ready (builder's call on the exact placeholder).
- **Reaching it:** entering an article whose real title (after redirects) is the bonus goal, matched the way the race goal is. Then: the finish chime plays, the count goes up by one, a notice says **"Bonus goal reached! Next: <title>"** once the next goal is picked (or "Bonus goal reached!" at once, with the HUD updating when the next is ready — builder's call), and the count is reported.
- **HUD:** the goal line reads `Bonus goal: <title>` while one is set.
- **Refresh while exploring:** as today (Part 4 deferred minor), a refresh after Keep exploring lands in solo explore and leaves the night; bonus play ends. The count already on the server stays on the results. Not fixed here.

### The bonus message (host's PC)

- New message type `bonus`: `{ token, count }`. `count` must be a whole number from 0 to 1000; anything else is refused like any bad message. Fixed fields only, same body-size cap.
- Through the friends' door and the host's door like `finish`, under the same per-token limit (5 messages a second) and the same retries in the client.
- `room.bonus(token, count, now)` takes it only when the player is in this race (`inRace`) and has **finished or gave up**, and only when `count` is higher than the stored one (it never goes down). Otherwise it is ignored with no error, like a late `finish`. It marks the player as seen.
- Each player gets `bonus: 0`, reset with the rest of their progress when a race starts; the snapshot carries `bonus` for each player.
- The cost to the host: one number per player, at most one change per bonus goal reached.

### Results everywhere

- **Win screen and pause screen** both show the results list. A player with `bonus > 0` gets `· N bonus` at the end of their row (`· 1 bonus` singular is fine: "bonus" doesn't change).
- **Corner tracker:** a done player's detail also ends with `· N bonus` when above 0. (My call: cheap, and explorers see the corner, not the results, while walking.)
- **Pause screen while exploring after a race night race:** the live results list (same rows, same order, same "(you)") sits on the pause screen, above the article path box. Builder's call on exact placement, keeping it inside the dark brown and gold style. It keeps updating while shown, and shows the lost-connection line like the win screen's.

### "Everyone's finished"

- Shown once per race, as a notice, on a page that is exploring after a race night race, when a snapshot first shows **no player in the race still racing**.
- Left players don't hold it back (they may never come back); waiting late joiners don't count.
- If it's already true when you press Keep exploring (you were last), it shows right away.
- Text: **"Everyone's finished. Press Esc for the results."**

## Left to the builder

- Module layout (a small pure module for picking goals and bonus matching is expected, tested with stubbed article loading).
- How many tries before falling back to one door away (a few; keep the article loads small: at most a handful per goal).
- Exact placement and styling of the pause-screen results.
- Whether the "reached" notice waits for the next goal's name.

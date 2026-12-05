# Pause, start and win screens: redesign (Milestone 6, project 2)

## Why

The pause screen "looks pretty good and works well" (the user's words), so
this is a refinement, not a rebuild. Playtesting showed four problems:

- Things are too small to read comfortably, the current article most of all.
- The route tracker is buried in the middle, and it doesn't show how many
  articles you've entered. The user wants that count to become a stat that
  players compare after a race. **Time still decides who wins.**
- Sound is coming in project 3 and needs its controls somewhere. Sound is
  **opt-in**: the game always opens muted.
- "Back to race setup" doesn't work (the same race comes back), and it ends
  the race without asking.

The start screen gets the same changes wherever it shares parts with the
pause screen.

## Goals

1. **Bigger and easier to read**, while keeping the clean look with lots of
   empty space.
2. **The HUD stays on while paused.** The HUD box in the top-left (article,
   section, goal) keeps exactly the size and position it has while you walk,
   and is drawn above the dark pause background instead of being dimmed by
   it. The pause screen's own small article line (`#status`) is then hidden
   once an article has loaded. It still shows "Loading…" and load errors.
3. **The route tracker is pinned to the very top** of the pause screen, centered.
   In a race its heading reads **"Your route · N trips"**. N counts every door
   walked through, back doors included, the same number the win screen
   already calls trips (`run.trips.length`). It reads "1 trip" for one.
4. **A trip count on the win screen next to the time:** two big numbers side by
   side, labeled "time" and "trips". Below them: "Shortest possible: N trips"
   (when the race knows it). Then the route lists, then the buttons, as today.
5. **A bigger timer.** The pause screen shows only "Time 2:14" in the middle
   (the goal moved to the HUD). It keeps the Courier font, at about 26px:
   bigger than today's 20px, a little smaller than the HUD's goal line (28px)
   and section line (39px).
6. **"CLICK TO RESUME"** in a race once you've stepped in (the race clock has
   started). Before that, and outside races, it still says "CLICK TO ENTER".
7. **The Wikipedia credit sits on the bottom edge** of the screen, centered,
   on the start screen, the pause screen and the win screen. The win screen
   has no credit today and gets one.
8. **A sound box in the bottom-right corner** of the start and pause screens:
   - a mute button: "🔇 Sound off" while muted, "🔊 Sound on" while not;
   - two sliders, **SFX** and **Music**. Each is an ordinary slider (a thin
     line and a round handle you drag) that snaps to 6 stops: off, 20, 40,
     60, 80 and 100%. Small tick marks show the stops, and the percentage is
     written at the right.
   - **Always muted when the game opens** (every load, every refresh). The two
     volumes are remembered between visits. Mute itself never is.
   - While muted, the sliders keep their positions but look greyed out.
   - The box is a bit smaller than the rest of the screen: about 9–10px text
     at half scale in the mockup (about 18–20px real).
   - Nothing plays yet. The controls only store their values and expose them
     for project 3.
9. **"Back to race setup" works, and asks first** (in a race). Clicking it opens a box in
   the game's own style (dark, gold border, centered over the pause screen):

   > **Leave this race?**
   > Your time and route will be lost.
   > [Leave race] [Keep racing]

   "Keep racing" is the highlighted, safe choice and has focus. Esc also
   means keep racing. Before the race clock has started, the second line
   reads "You haven't started yet." instead. When the button appears
   because a saved article failed to load and there's no race, it leaves
   right away with no box, since nothing can be lost. "Leave race" goes back to the setup with this race
   filled in (what the button was always meant to do).

## Non-goals

- No sound plays in this project (project 3).
- No player names, players tracker or finish notices. (The v3 mockup's NAME
  field was only to place it. It's not built here.) Those are Milestone 7
  (now listed in DESIGN.md §7). **The HUD's top-right corner stays empty**
  for that tracker, so nothing in this project may go there.
- The HUD while walking doesn't change.
- The setup form's working (fields, dice, difficulty, the friends' view)
  doesn't change. Only its sizes change.
- No minimap (project 4).

## Anti-goals (a failure even if it works)

- Any sound or any unmuted state when the game opens.
- A crowded screen: the extra size must not eat the empty space that makes
  it look clean.
- Clicks on the sound box or the leave box locking the mouse and dropping
  you into the game. Today any click on the pause screen does that.
- Leaving a race without being asked, or the leave box failing to leave.

## Constraints

- Race logic stays out of `museum.js`, `geometry.js` and `textures.js`.
- Look: the existing dark brown, gold and cream style. Courier for labels
  and the timer, Arial for article names.
- Designed at 1920×1080 (the mockups). It must still fit without pieces
  overlapping at 1280×720. Below that, the pinned pieces may stack or shrink
  (builder's call), but nothing may become unclickable.

## Approaches considered

Only one sensible way was found. These are the calls inside it:

| Decision | Picked | Not picked, and why |
|---|---|---|
| Sliders | The browser's own range slider (`<input type="range" step=20>`), styled | A hand-drawn slider has to rebuild mouse, keyboard and touch handling, and the user found the boxed version unintuitive |
| Leave prompt | A box in the game's style | The browser's `confirm()` can't be styled and looks out of place |
| Volume storage | Its own `localStorage` entry | The race save (`sessionStorage`) is wiped when leaving a race and is per-tab. Volumes should outlive both |
| HUD while paused | Keep the HUD element and stack it above the pause background | Copying its text into the pause screen would duplicate it and drift out of sync |

## The "Back to race setup" bug

The click calls `clearState(sessionStorage)` and then `location.reload()`.
The page-close save (`addEventListener('pagehide', () => save())` in
`src/main.js`) then runs during the reload and writes the run straight back,
so the reload restores the same race. The fix is a "leaving" state that stops
every save once the player has chosen to leave. "New race" on the win screen
does the same clear-then-reload, so it gets the same fix. A test must
reproduce the bug (fail) before the fix.

## Mockups (agreed)

Version 3 of the mockups, shown in the browser companion, is the agreed
look. The pause screen in a race, at half scale:

```
┌──────────────────────────────────────────────────────────────┐
│▌Cordyline fruticosa   ┌ YOUR ROUTE · 4 TRIPS ─────────────┐  │
│▌3. Uses               │ Tea → Sri Lanka → Hawaii → ↩ Sri… │  │
│▌Goal: Coffee          └───────────────────────────────────┘  │
│                                                              │
│                        WIKI MUSEUM                           │
│                         Time 2:14                            │
│                      CLICK TO RESUME                         │
│                    [Back to race setup]                      │
│           WASD move · mouse look · Shift sprint · …          │
│                                              ┌ 🔇 Sound off ┐│
│                                              │ SFX  ──●─ 60%││
│                                              │ MUSIC ─●── 40%││
│        Article text from Wikipedia, CC BY-SA 4.0.            │
└──────────────────────────────────────────────────────────────┘
```

The start screen is today's setup form at about 1.3× size. Its title, hint,
credit and sound box match the pause screen.

## Left to the builder

These are my calls, open to the user's correction:

- **Sizes:** "about 1.3×" for the pause and start screen text, buttons,
  fields and route tracker. The title grows less, about 10%. Exact pixel
  values follow the mockup.
- **Route tracker width:** at most about 640px real (today's width), so it
  never reaches into the top-right corner kept for Milestone 7. Long routes
  wrap inside the box and scroll past a few rows, as today. It sits at the
  very top, centered in the space right of the HUD. If that space is too
  narrow (a long article name or a small window), it moves to just below the
  HUD instead. The centered column (title, timer, buttons) shifts down to
  stay clear of it rather than being overlapped.
- **The pause-screen timer keeps counting** while the pause screen is open
  (the race clock never stops). It updates about once a second.
- **Moving a slider while muted turns sound on.** Dragging a volume is a clear
  choice to hear it. The mute button still toggles it either way.
- **Default volumes** on a first visit: SFX 60%, Music 40%.
- **Outside a race**, the tracker heading stays "Your path" with no count.
  That list is the way back, not a history, so a count would mislead.
- **Where the sound box shows:** on the start and pause screens only, not on
  the win screen.
- **The sound settings' interface** for project 3: a small module, for example
  `src/sound-settings.js`, that loads and saves `{ sfx, music }` (0–100, steps
  of 20), keeps `muted` (always true at load), and lets other code read the
  values and hear about changes. Names are the builder's.
- **Stopping clicks** on the sound box and the leave box from reaching the
  pause screen's click-to-lock handler.
- **Tests:** the sound settings (opens muted, remembers volumes, snaps to
  stops, ignores broken saved values), the leave flow (asks first, Esc keeps
  racing, leaving doesn't bring the race back), the trip label, the resume
  label, and the win screen's stats. DOM tests use linkedom on `index.html`,
  like the reader tests. `main.js` can't load in tests (WebGL, no exports),
  so the save-and-leave logic moves into a small testable module.

# A bright sky, skylights and warm haze — design

*2026-12-02. Milestone 4 (museum build-out), piece 4 (replaces "decoration
for blank walls").*

## Why

The museum should feel **quiet, contemplative, bright and airy**. Right now
the dark fog makes big spaces (above all the rotunda) feel like a horror
game, and long stretches of blank wall feel like something is missing.
Light from outside fixes both: it gives the walls something to hold (light,
not objects) and makes the building feel real, with an outside, instead of
floating in a void.

## Goals

- **One outside, everywhere:** a bright, warm, featureless sky: warm white
  straight up, fading slowly to light yellow at the horizon. Nothing to
  focus on (no landscape, sun or clouds).
- **Skylights throughout the museum**, most importantly over the rotunda.
  Looking up into one, you can tell you're peering out of the building into
  open space, not at a light panel.
- **Light pours in:** a soft beam under every skylight and a slanting one
  from every window.
- **Warm light haze instead of dark fog:** distant things fade into the same
  light yellow as the horizon.

## Non-goals and anti-goals

- No decorative objects in the halls (alcoves, vases, busts): they pull
  focus from the article. The old-museum paneling and lamps are out too.
- The windows' four times of day and painted landscapes are removed.
- The portals stay as they are for now (their look may change later, as the
  museum's style settles).
- Anti-goal: anything that makes the museum feel busy or crowded.

## Approaches (how the sky is built)

- **A. The sky is the scene's background (chosen).** It's drawn wherever
  nothing else is, so any opening in a wall or ceiling shows it. The fog is
  the horizon color, so fog blends into sky. Simplest, and the sky always
  matches.
- **B. A painted backdrop behind each opening** (how windows work now).
  Rejected: it caused the visible corners and repeated suns, and dozens of
  skylights would each need one.
- **C. A giant sky dome around the museum.** Rejected: looks the same as A
  but costs more to draw and needs things drawn further away.

## The design

### Sky and haze

- The background is a low-res vertical gradient (visible PS1-style bands):
  warm white at the top to light yellow at the horizon, and the same light
  yellow below the horizon (no ground: a warm void).
- The fog color becomes that light yellow. How quickly things fade may be
  tuned in playtesting.
- Lighting may be brightened a little to match.

### Skylights

A skylight is an opening in the ceiling with a **short stone shaft** going up
(about a meter), so you see depth and then sky. A soft beam of light falls
from it to the floor, with a faint patch of light where it lands.

- **Rotunda:** one large round opening (an oculus) in the middle of the
  ceiling, above the centerpiece, which gets the beam. The article title
  still hangs in the middle.
- **Central halls:** a row down the middle, about one every 9 m (the cloister
  mockup's spacing).
- **Pillared halls:** a row down the middle, between the pillars.
- **Gallery rooms, cabinets and reading rooms:** one per room, in the middle.
- **Hallways from the rotunda:** one small one per chamber.

### Windows

- The window at the end of each central hall stays (stone frame and bars),
  now showing the same sky.
- A slanting beam falls through it onto the floor in front.

### Cleanup

- The mockup code (`src/spike-styles.js` and the lines marked SPIKE) is
  removed.
- The time-of-day textures and the curved panoramas go.

## Left to the builder

- Exact colors, band count, fog distances and light levels (tuned in
  playtesting).
- Skylight sizes and shapes per room type, shaft depth, beam brightness.
- How the ceilings are cut (one piece with holes, so no seams show).
- Whether things that ignore the fog (the portals) can still be seen past
  the haze.

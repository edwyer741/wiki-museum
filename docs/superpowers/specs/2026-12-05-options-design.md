# Options box (Milestone 6 addition)

Short design, approved by the owner on 2026-12-05.

## Why

Polish taken from other first-person games, so the game is comfortable for
more people. Mouse speed is the most common complaint in any first-person
game. Head bob combined with the PS1 wobble can make some people feel
motion sick. Some players need the mouse inverted, or a wider view.

## What

A new **options box** directly above the sound box (bottom-right of the
start/pause screen, wherever the sound box shows), in the same dark brown
and gold style and at the same size:

- **Mouse sensitivity:** a slider. Today's speed sits in the middle.
- **Field of view:** a slider from 60° to 90°. Starts at today's 70°.
- **Head bob:** on/off. Starts on.
- **Invert mouse:** on/off. Starts off. Up/down only.

Changes take effect immediately and are remembered between visits (like the
volumes, in localStorage). A bad or missing saved value falls back to its
starting value.

## Goals, non-goals

- Goals: the four settings above, working right away, remembered.
- Non-goals: key rebinding, graphics settings, a separate settings screen,
  a reset button.
- Anti-goals: anything that changes how the game looks or plays for someone
  who never touches the box. The defaults must equal today's game exactly.

## Constraints

- **Footsteps follow the head bob's timing** (controls.js `bobTime`,
  sound-logic.js `stepsCrossed`). With head bob off, the timing keeps
  running and footsteps keep playing; only the camera stops moving up and
  down.
- Clicks inside the box must stop there, like the sound box (a click that
  reaches the pause screen locks the mouse and resumes the game).
- The race and museum code stay untouched (museum.js, geometry.js,
  textures.js).
- The menu click sound plays for the box's buttons, like the other screen
  buttons.

## Approaches

1. **(Chosen)** A small settings module like `sound-settings.js`
   (load/save, defaults, change listeners), a binder like `bindSoundBox`
   in panels.js, and the controls and camera reading the settings.
   It follows the pattern the sound box already uses, and is easy to test.
2. Read the inputs straight from the page each frame. Fewer files, but
   saving and loading get scattered and it's hard to test.
3. A general settings screen replacing the sound box. More than was asked;
   the owner wants a box above the sound box.

## Builder's calls (Claude's, not the owner's)

- Sensitivity has 9 stops, 1 to 9, with 5 = today's speed (0.0022 radians
  per pixel); each stop is 1.25 times the one below (about 0.4× to 2.4×).
  The slider shows the stop number.
- Field of view moves in 5° steps and shows "70°".
- The two on/off settings are buttons that read "Head bob: on" /
  "Invert mouse: off", styled like the Sound button.
- The box's title row reads "OPTIONS", like the slider names' style.

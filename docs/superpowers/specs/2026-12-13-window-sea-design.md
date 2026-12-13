# A calm sea seen through the windows (short design)

**Why:** the museum should feel bright, calm and airy. Today every window
shows the same plain sky gradient as the skylights. A faint landscape
outside the windows makes the building feel like it stands somewhere
peaceful.

**Goal:** looking out any window (room-chain dead ends, pillared halls,
each wing's central hall) shows a calm, pale sea reaching to the horizon,
with a few low islands. It is "vaguely visible": washed toward the warm
horizon haze, low contrast.

**Non-goals:** no change to the sky itself, the skylights, the rotunda's
oculus, fog, lighting or textures. No moving water.

**Anti-goal (from the user):** nothing new may be seen looking up into a
skylight. Long skylights can be seen through at angles as low as about
2° in pillared halls, so painting the sea into the shared sky is ruled out.

**Approaches considered:**
- Window-only scenery (picked): each window opening gets an invisible
  pane that marks the screen where you look through a window; a sea
  panorama around the viewer is drawn only there. Skylights have no pane,
  so they can't show it, by construction.
- Paint it into the sky: leaks into long skylights.
- Real 3D islands outside the building: the wings fan out, so scenery
  behind one window can cut through another wing's rooms.

**Design (approved 2026-12-13, the user picked "Calm sea and islands"
from three mockups):**
- A panorama around the camera, like the sky: it never gets closer as you
  walk. Above the horizon it is see-through except for the islands, so the
  existing sky shows. Below the horizon: pale sea, a little bluer further
  down, with sparse light glints. Islands rise at most 3° above the
  horizon. All colours mixed mostly toward the haze colour (SKY_HORIZON).
- Drawn after the building and before glowing beams, so light from the
  windows still falls across it; window bars and frames stay in front.
- PS1 look: nearest-pixel texture, no smoothing.

**Left to the builder:** panorama size and island shapes; the exact
rendering mechanism (a stencil mask is the expected one).

**Built on** the branch `window-sea`; main is untouched until the user
says to merge.

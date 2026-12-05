# Milestone 6, project 1: section signs and E everywhere

Approved 2026-12-04. Short design (a small project).

## Intent

Milestone 6 is polish. The user broke it into four projects, in this order:
1. **Section signs and E everywhere** (this document), plus the six small
   race fixes listed under Milestone 6 in `docs/DESIGN.md`.
2. A redesign of the HUD, pause screen and start screen.
3. Opt-in sound: the game always opens muted; separate volumes for sound
   effects and music.
4. A minimap, as an experiment only (built last, off by default; the user
   expects it adds clutter for little help).

**Why this project:** pressing E on a door is the feature the user likes
most: it shows the sentence where the link appears in the current article,
which gives context "without giving too much away". They want that same
kind of context on everything you can press E on. They also want the signs
that describe a section (subsections and room counts) to look consistent,
and pressing E on them to show that information instead of only a title.

**Anti-goal:** E must never reveal where a door leads or preview the next
article. The race rewards reading the museum's layout; E explains what's
already on the walls.

## Approaches

- **Extend what's there (chosen).** Signs stay small pixel images drawn on
  canvases in the museum (`src/labels.js`, `src/museum.js`); the reader
  (`src/reader.js`) gains a view per kind of object.
- Crisp web-page overlays for signs: rejected, breaks the PS1 look.
- Fetching extra information from Wikipedia: rejected, not needed:
  everything shown comes from the museum's own layout.

## Design

1. **One sign style, "A: dark and gold"** (chosen from mockups), for the
   rotunda sign above each wing's doorway, the wing board (directory) and
   the subsection signs in the central halls: background `#2a1a10`, border
   `#c89040`, title `#f0d080`, rows a lighter gold (`#e0c890`).
   Everything that helps you find your way (doors, signs, board) is dark and
   gold; cream stays only for the article's own text (paragraph panels).
   **Three levels of detail** (user's change, 2026-12-04): the 3D sign shows
   only a name; aiming at it (the box in the lower-left corner) adds the
   counts; E shows everything.
   - **Rotunda sign.** In 3D: only the number and name ("4. Cultivation and
     harvesting"), as today. Aiming: the count line ("3 subsections ·
     6 rooms"; a wing whose only subsection has its own name says just
     "6 rooms"). E: everything on the wing board.
   - **Wing board.** Same content as today (title, then each subsection and
     its room count), restyled dark and gold. Aiming and E: the same as the
     rotunda sign.
   - **Subsection sign.** In 3D: only the subsection name, as today. Aiming:
     the section it belongs to and its room count ("2 rooms"; a "(cont.)"
     sign says "2 more rooms"). E: the same information as aiming.
2. **E window for signs:**
   - Rotunda sign and wing board: kicker "Wing 4", heading the section name,
     then the count line, then every subsection with its room count (the
     full list, even where the board shortens it to "… and N more").
   - Subsection sign: kicker the section ("4. Cultivation and harvesting"),
     heading the subsection name, then its room count.
3. **Back door E:** kicker "Back door", heading the previous article, then
   the sentence in the previous article where you took the door, with the
   current article's link highlighted. The sentence is kept in the trail
   (`path`), so it survives a refresh. If it's missing (an old save), the
   window just says where the door goes.
4. **Portal E:** kicker "Portal", heading "Back to the rotunda", then "You'll
   come out in front of the [section] doorway."
5. **Unchanged:** doors, paragraph panels and pictures keep their E.
6. **The six small race fixes** from the Milestone 6 list in `DESIGN.md`.
7. **Checks:** each new piece gets a test that fails first; every sign and
   E window is checked in the browser, with a before/after of the signs in
   the real museum shown to the user.

## Constraints

- This project changes `src/museum.js` (signs are built there). That's
  museum work, so it's expected; race logic still stays out of it.
- Sign text sizes must stay readable at their real sizes: rotunda sign
  5.2 × 2 m, board 2.4 m wide, subsection sign 4.4 × 1.1 m.

## Left to the builder

Exact font sizes and line spacing on each sign, the wording of the
back-door fallback, and how the room counts are passed from the museum
builder to the reader.

# Sound — design

Milestone 6, project 3. Status: draft for review, 2026-12-05.

## Intent

Sound is opt-in. The game always opens muted; a player who turns it on gets
calm atmosphere, not "game sounds". The owner's words: the music must be
"unassuming", "atmospheric and zen", and something players never grow tired
of; every sound effect follows the same idea. Nothing should draw attention
except the one chime when you finish a race.

Success: a player who unmutes leaves sound on for a whole race and never
feels like muting it again.

## Goals

- Music: one ambient track, looping forever with a crossfade so the restart
  can't be heard.
- Six sound effects: footsteps, the door, the reader opening and closing, the
  finish chime and menu clicks. Plus a very faint room hum.
- The sound box from project 2 (`src/sound-settings.js`, `src/panels.js`)
  controls everything: mute, the music volume and the sound-effects volume.
- The music credit next to the Wikipedia credit.

## Non-goals

- No 3D or positional sound (sounds don't come from places in the museum).
- No per-article or per-section sounds, no second music track.
- No sound settings beyond what the sound box already has.

## Anti-goals (a failure even if it works)

- Anything loud, sharp or repetitive enough that a player notices it as
  "a sound effect". Footsteps are the biggest risk: they play all the time.
- Sound that plays before the player turned it on, or a download of the
  music before they asked for music.
- Sound that makes the game wait (a loading pause, a stutter on a door).

## Constraints

- Browsers block sound until the player clicks or presses a key. Turning
  sound on is always a click (the mute button) or a drag (a slider), so the
  audio starts inside that click. Nothing tries to play before.
- The repo is public and on GitHub Pages: every file must allow sharing.
- Race logic stays out of `museum.js`, `geometry.js` and `textures.js`. Sound
  isn't race logic, but it also doesn't belong in the museum builder: the
  museum, controls and reader only report what happened (callbacks), and
  the sound code decides what to play.
- No new libraries.

## Approaches

1. **The browser's audio mixer (Web Audio). Chosen by the owner.** One mixer
   with a music channel and an effects channel under a mute. Short effects
   are loaded into memory once and play instantly, which keeps footsteps on
   the head bob. The song streams from its file and is crossfaded by the
   mixer. No new libraries.
2. **Simple audio tags.** One `<audio>` player per sound. Least code, but
   footsteps drift late, overlapping sounds need extra players, and the
   crossfade is done by nudging volumes on a timer.
3. **A sound library (Howler.js).** Wraps approach 1; a dependency for
   things the browser already does.

## The sounds (all chosen by the owner)

| Moment | Sound | Source and licence | Level |
|---|---|---|---|
| Music, always | "Ethereal Relaxation", Kevin MacLeod | incompetech.com, CC BY 4.0: credit required | music channel |
| Footsteps | Concrete steps (6), with a "marble-hall echo" | "Footsteps" by GboxMikeFozzy, OpenGameArt, CC0; echo added here | relatively quiet |
| Going through a door or portal | "Whoosh, deep" | Made here with ffmpeg; no licence | normal |
| Reader opens | "Book opening" (`bookOpen`) | Kenney, RPG Audio, CC0 | normal |
| Reader closes | "Book set down" (`bookPlace1`) | Kenney, RPG Audio, CC0 | normal |
| Finishing a race | "Two bowls" | Made here with ffmpeg; no licence | normal: the one sound meant to be noticed |
| Menu clicks | "Click" (`click_001`) | Kenney, Interface Sounds, CC0 | normal |
| Room hum | "Air and a low tone" | Made here with ffmpeg; no licence | very faint |

The owner listened to every one of these on a listening page and picked
them. The listening page and the finished files are in
`.superpowers/brainstorm/sound/` (git-ignored). The file names there:

| Sound | File(s) |
|---|---|
| Music | `ethereal-64k.m4a` (AAC 64 kb/s, 14 MB, "fast start" so it streams) |
| Footsteps | `s-subwayhall-1.mp3` … `s-subwayhall-6.mp3` |
| Door | `m-whoosh-b.mp3` |
| Reader opens | `k-bookOpen.mp3` |
| Reader closes | `k-bookPlace1.mp3` |
| Finish | `m-bowl-b.mp3` |
| Click | `k-click_001.mp3` |
| Room hum | `m-hum-b.mp3` is the sample the owner heard; it fades in and out, so the game needs a seamless version (below) |

How the "made here" sounds and the echo were made, so they can be remade
(ffmpeg):

- **Marble-hall echo** (footsteps): `lowpass=f=3500,aecho=0.8:0.6:70|130:0.22|0.12,apad=pad_dur=0.25`,
  then each step evened out to a peak of −14 dB.
- **Whoosh, deep:** brown noise, 1.8 s, `lowpass=f=700`, fade in 0.8 s, fade
  out 1.0 s (half-sine curves).
- **Two bowls:** two singing-bowl tones (294 Hz, then 440 Hz 0.4 s later),
  each a sine with partials at ×2.76 and ×5.4 decaying over about 3 s.
- **Air and a low tone:** brown noise through `lowpass=f=220`, mixed with a
  faint 55 Hz and 110 Hz tone. For the game: the same recipe, with no fades,
  cut so its end runs straight into its start (for example, make 30 s and
  crossfade its last 2 s into its first 2 s), so it loops with no seam.

The game's files go in `public/sound/` (Vite copies `public/` into the build
as-is). Give them plain names: `music.m4a`, `step-1.mp3` … `step-6.mp3`,
`door.mp3`, `reader-open.mp3`, `reader-close.mp3`, `finish.mp3`,
`click.mp3`, `hum.mp3`. A `public/sound/CREDITS.txt` lists each file's
source, author and licence (the table above).

## How each sound behaves

### Turning sound on and off

- The game opens muted (project 2). No audio is set up until the player
  first unmutes: the mute button, or moving either slider (which also
  unmutes). That click starts the mixer.
- **Sound stays on through the game's own reloads** (owner's decision).
  "New race" and "Leave race" (after "Leave this race?") reload the page.
  Before reloading, the game notes in `sessionStorage` that sound was on;
  the next load reads and clears that note and starts unmuted. Any other
  load (a refresh, a new visit, a race link) still opens muted, as project 2
  decided. Browsers won't play sound after a reload until the player clicks
  or presses a key, so the sound box shows "Sound on" right away and the
  sound starts at the player's next click or key press (usually "Start
  race", a level button or the dice). The button's own click sound plays
  just before the reload.
- Mute silences everything at once. Unmuting brings back what should be
  playing right now (the music, and the hum if you're in the museum).
- The two sliders set the music and effects channels. Their 0–100 values
  map to loudness on a curve, so each step of the slider sounds like an even
  step. The exact curve is the builder's call.
- Music at 0 counts as "no music": the song isn't downloaded or played. The
  song starts downloading the first time sound is on and the music volume is
  above 0.

### Music

- Plays everywhere once on: start screen (including the race setup), museum, pause screen, reader, win
  screen.
- Streams from its file (it is far too long to load into memory whole: two
  `<audio>` elements feeding the mixer, one per copy for the crossfade): playback starts within a second or two, and the
  game never waits for it. If it fails to load (offline), there's simply no
  music, with no error shown.
- Loops forever with a crossfade. The track already fades out over its last
  10 seconds, so a new copy starts from 0:00 about 10 seconds before the old
  one ends and fades in over about 8 seconds. The owner heard this on the
  listening page ("Hear the loop point").

### Footsteps

- One step on each half cycle of the head bob (the bob in `controls.js`
  advances 9 per second walking and 14 sprinting, so a step every π of it).
  That's about 3 steps a second walking and 4.5 sprinting: the pace the owner
  approved on the listening page.
- Steps only while you're actually moving: not while frozen (doors), not on
  the pause screen, and not while pushing into a wall without moving.
- The six steps are used in turn, never the same one twice in a row.
- "Relatively quiet": clearly below the other effects at the same slider
  setting.

### Door

- The whoosh plays when the fade starts, for both doors and portals. It
  fits inside the fade (`FADE_MS` is 350 ms; the whoosh is 1.8 s and its
  tail runs into the new article).
- If the door fails to open, the whoosh has already played; nothing more.

### Reader

- "Book opening" when the reader opens; "Book set down" when it closes,
  however it closes (E, Esc, or walking through a door with it open).
- Closing only plays if it was actually open. (`travel()` calls
  `reader.close()` on every door: no sound if it was already closed.)

### Finishing a race

- "Two bowls" plays once, at the moment you reach the goal.
- Not again if the win screen comes back after a refresh, and not on "Keep
  exploring".

### Menu clicks

- Every button on the start/pause screen, the win screen and the "Leave this
  race?" box clicks: that includes the race setup's buttons (the levels,
  the dice, "Random pair", "Start race", "Copy race link"; `src/setup.js`),
  and including the mute button (so turning sound on
  confirms itself with a click).
- Not the click on the pause screen itself that drops you back into the
  game, and not the slider handles.

### Room hum

- Very faint, under the music; most players shouldn't consciously hear it.
  It's on the effects channel.
- Plays only while you're in the museum: from when you click in until the
  pause, start or win screen shows. It fades in and out over about a second
  rather than cutting.
- It keeps playing while the reader is open (you're still in the museum).

### Background tab

- My call: when the player switches to another tab or minimizes the window,
  all sound pauses (the mixer suspends); it resumes when they come back. A
  calm track playing from a hidden tab is easy to forget and annoying to
  hunt down.

## The credit

The music credit sits on the bottom edge with the Wikipedia credit, as one
more line or a second sentence in the same `.credit` paragraph, in the same
style. Wording from incompetech's attribution, made to read like the
Wikipedia line:

> Music: "Ethereal Relaxation" by Kevin MacLeod (incompetech.com), under
> CC BY 4.0.

with links to incompetech.com and the licence
(https://creativecommons.org/licenses/by/4.0/).

The owner asked for it on the pause screen. The start screen is the same
element, so it shows there too. My call: also on the win screen, which has
its own copy of the credit; project 2 put the credit on the bottom edge of
all three screens.

The Kenney sounds and the footsteps are CC0 and need no credit;
`CREDITS.txt` names them anyway.

## Left to the builder

- The exact loudness of each sound within its channel (the "Level" column
  is the brief: footsteps relatively quiet, the hum very faint), tuned by
  listening in the browser.
- The slider-to-loudness curve.
- How the code is split (a sound module, and where the callbacks go), within
  the constraint above.
- How the seamless hum loop is made, as long as it sounds like the sample
  the owner picked.
- Automated tests for whatever doesn't need a real audio device (step
  timing, the crossfade timing, the volume curve, which events play what),
  and browser checks for the rest.

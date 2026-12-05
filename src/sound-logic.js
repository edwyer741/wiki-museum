// The rules behind the game's sound, kept apart from the audio code so they
// can be tested: how loud a slider setting is, when a footstep falls, which
// step plays next, and when the music's next loop starts.

// A slider (0–100) to loudness. Hearing is roughly logarithmic, so a curve
// makes each slider stop sound like an even step.
export function volumeGain(v) {
  return (v / 100) ** 2;
}

// Footsteps fall on each half cycle of the head bob (controls.js), so one
// step each time the bob passes a multiple of π.
export function stepsCrossed(before, after) {
  return Math.floor(after / Math.PI) - Math.floor(before / Math.PI);
}

// The next of `n` footstep sounds: any but the one just played.
export function nextStepIndex(last, n, random = Math.random) {
  if (n < 2) return 0;
  const pick = Math.min(n - 2, Math.floor(random() * (n - 1)));
  return pick >= last ? pick + 1 : pick;
}

// The track fades out over its last 10 seconds: the next copy starts there
// and fades in over 8.
export const LOOP_OVERLAP = 10;
export const LOOP_FADE = 8;
export function loopStartAt(duration) {
  return duration - LOOP_OVERLAP;
}

// How loud each sound is within its channel. Footsteps play all the time,
// so they're quiet; the hum should barely be heard. Tuned by ear with the
// owner (2026-12-05): the reader closing and the music were turned down twice.
export const LEVELS = {
  step: 0.35,
  door: 0.8,
  readerOpen: 0.8,
  readerClose: 0.44,
  finish: 1,
  click: 0.6,
  hum: 0.12,
  music: 0.36, // the music channel, under its slider
};

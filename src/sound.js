// The game's sound: one mixer (the browser's Web Audio) with a music channel
// and a sound-effects channel under a mute, driven by the sound box's
// settings (sound-settings.js).
//
// Nothing is set up while sound is off. Browsers only let a page start
// audio during a click or key press, so the mixer starts inside the sound
// box's click, or, after a reload that kept sound on, at the next click or
// key press anywhere.
//
// Short effects are loaded into memory and play instantly. The song is far
// too long for that: it streams through two <audio> players that take turns,
// the next one fading in as the last fades out (see sound-logic.js).

import { volumeGain, nextStepIndex, loopStartAt, LOOP_FADE, LEVELS } from './sound-logic.js';

const EFFECTS = {
  door: 'door.mp3',
  readerOpen: 'reader-open.mp3',
  readerClose: 'reader-close.mp3',
  finish: 'finish.mp3',
  click: 'click.mp3',
  hum: 'hum.wav',
};
const STEPS = 6; // step-1.mp3 … step-6.mp3
for (let i = 1; i <= STEPS; i++) EFFECTS[`step${i}`] = `step-${i}.mp3`;
const HUM_FADE = 0.3; // seconds: the hum reaches its level in about a second

export function createSound(settings, env) {
  const { AudioContext, Audio, fetch, document, base = './sound/' } = env;
  let ctx = null;
  let master, musicGain, sfxGain, humGain;
  const buffers = {}; // effect name → decoded sound
  let music = null; // { copies: [{ el, gain }], current, playing: Set }
  let inMuseum = false;
  let lastStep = -1;

  // Called only during a click or key press.
  function start() {
    if (ctx) {
      if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
      // A gesture the browser didn't count (Esc, say) left the song
      // unstarted: try again now.
      apply();
      return;
    }
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.connect(master);
    sfxGain = ctx.createGain();
    sfxGain.connect(master);
    humGain = ctx.createGain();
    humGain.gain.value = 0;
    humGain.connect(sfxGain);
    for (const [name, file] of Object.entries(EFFECTS)) load(name, file);
    apply();
    setInMuseum(inMuseum);
  }

  function load(name, file) {
    fetch(base + file)
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        buffers[name] = buffer;
        if (name === 'hum') startHum(buffer);
      })
      .catch(() => {}); // a missing sound just stays silent
  }

  function startHum(buffer) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(humGain);
    source.start();
  }

  // Brings the mixer in line with the settings.
  function apply() {
    if (!ctx) return;
    master.gain.value = settings.muted ? 0 : 1;
    musicGain.gain.value = volumeGain(settings.music) * LEVELS.music;
    sfxGain.gain.value = volumeGain(settings.sfx);
    const musicOn = !settings.muted && settings.music > 0;
    if (musicOn && !music) startMusic();
    else if (music) for (const i of music.playing) {
      if (musicOn) music.copies[i].el.play().catch(() => {});
      else music.copies[i].el.pause();
    }
  }

  function startMusic() {
    const copies = [0, 1].map((i) => {
      const el = new Audio(base + 'music.m4a');
      el.preload = 'auto';
      const gain = ctx.createGain();
      ctx.createMediaElementSource(el).connect(gain);
      gain.connect(musicGain);
      el.addEventListener('timeupdate', () => onTime(i));
      el.addEventListener('ended', () => music.playing.delete(i));
      return { el, gain };
    });
    music = { copies, current: 0, playing: new Set([0]) };
    copies[0].el.play().catch(() => {}); // offline: no music, no error
    // Safari only lets an <audio> play later (at the loop point, half an
    // hour from now) if it first played during a click: play the second
    // copy now, silently, and stop it.
    const second = copies[1];
    second.gain.gain.value = 0;
    second.el
      .play()
      .then(() => {
        if (music.current !== 1) second.el.pause();
      })
      .catch(() => {});
  }

  // Near the end of the playing copy, the other one starts from the top and
  // fades in (the track fades itself out).
  function onTime(i) {
    if (i !== music.current) return;
    const { el } = music.copies[i];
    if (!Number.isFinite(el.duration) || el.currentTime < loopStartAt(el.duration)) return;
    const j = 1 - i;
    const next = music.copies[j];
    const now = ctx.currentTime;
    next.el.currentTime = 0;
    next.gain.gain.cancelScheduledValues(now);
    next.gain.gain.setValueAtTime(0, now);
    next.gain.gain.linearRampToValueAtTime(1, now + LOOP_FADE);
    next.el.play().catch(() => {});
    music.playing.add(j);
    music.current = j;
  }

  function play(name) {
    if (!ctx || settings.muted) return;
    let key = name;
    if (name === 'step') {
      lastStep = nextStepIndex(lastStep, STEPS);
      key = `step${lastStep + 1}`;
    }
    const buffer = buffers[key];
    if (!buffer) return; // not loaded yet
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = LEVELS[name];
    source.connect(gain);
    gain.connect(sfxGain);
    source.start();
  }

  // The room hum: only while you're in the museum.
  function setInMuseum(on) {
    inMuseum = on;
    if (humGain) humGain.gain.setTargetAtTime(on ? LEVELS.hum : 0, ctx.currentTime, HUM_FADE);
  }

  settings.onChange(() => {
    if (!settings.muted) start();
    apply();
  });
  const onGesture = () => {
    if (!settings.muted) start();
  };
  document.addEventListener('pointerdown', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
  document.addEventListener('click', onGesture, true);
  // A hidden tab goes quiet; coming back brings the sound back.
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (!settings.muted) ctx.resume();
  });

  return { play, setInMuseum };
}

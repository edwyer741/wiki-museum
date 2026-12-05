import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSound } from '../src/sound.js';
import { createSoundSettings, rememberSoundOn } from '../src/sound-settings.js';
import { volumeGain, LEVELS, LOOP_FADE } from '../src/sound-logic.js';

// --- A small fake of the browser's audio ------------------------------------

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function param(value = 1) {
  return {
    value,
    events: [],
    target: undefined,
    setValueAtTime(v, t) { this.value = v; this.events.push(['set', v, t]); },
    linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); },
    setTargetAtTime(v, t) { this.target = v; this.events.push(['target', v, t]); },
    cancelScheduledValues() {},
  };
}
const node = (extra) => ({ to: null, connect(n) { this.to = n; return n; }, disconnect() {}, ...extra });

function fakeEnv() {
  const env = { contexts: [], audios: [], fetched: [], held: false, pending: [] };
  env.AudioContext = class {
    constructor() {
      env.contexts.push(this);
      this.state = 'running';
      this.currentTime = 0;
      this.destination = { name: 'destination' };
      this.gains = [];
      this.sources = [];
      this.calls = [];
    }
    createGain() { const g = node({ gain: param(1) }); this.gains.push(g); return g; }
    createBufferSource() {
      const s = node({ buffer: null, loop: false, started: false, start() { this.started = true; }, stop() {} });
      this.sources.push(s);
      return s;
    }
    createMediaElementSource(el) { const n = node({ el }); (this.media ??= []).push(n); return n; }
    decodeAudioData(data) {
      const buffer = { duration: 1, url: data.url };
      if (!env.held) return Promise.resolve(buffer);
      return new Promise((resolve) => env.pending.push(() => resolve(buffer)));
    }
    suspend() { this.calls.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
    resume() { this.calls.push('resume'); this.state = 'running'; return Promise.resolve(); }
  };
  env.Audio = class {
    constructor(src) {
      env.audios.push(this);
      this.src = src;
      this.paused = true;
      this.plays = 0;
      this.currentTime = 0;
      this.duration = NaN;
      this.listeners = {};
    }
    play() {
      this.plays++;
      if (env.rejectPlay) return Promise.reject(new Error('NotAllowedError'));
      this.paused = false;
      return Promise.resolve();
    }
    pause() { this.paused = true; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    fire(type) { (this.listeners[type] ?? []).forEach((fn) => fn({ type })); }
  };
  env.fetch = (url) => {
    env.fetched.push(url);
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) });
  };
  const listeners = {};
  env.document = {
    hidden: false,
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    fire(type) { (listeners[type] ?? []).forEach((fn) => fn({ type })); },
  };
  return env;
}

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
const ctxOf = (env) => env.contexts[0];
const master = (ctx) => ctx.gains.find((g) => g.to === ctx.destination);
const channels = (ctx) => ctx.gains.filter((g) => g.to === master(ctx));
const playing = (env) => env.audios.filter((a) => !a.paused);

function setUp({ keptOn = false } = {}) {
  const env = fakeEnv();
  const session = fakeStorage();
  if (keptOn) rememberSoundOn(session, { muted: false });
  const settings = createSoundSettings(fakeStorage(), session);
  const sound = createSound(settings, env);
  return { env, settings, sound };
}

// --- Tests -------------------------------------------------------------------

test('nothing is set up while muted', () => {
  const { env } = setUp();
  assert.equal(env.contexts.length, 0);
  assert.equal(env.audios.length, 0);
  assert.equal(env.fetched.length, 0);
});

test('unmuting starts the mixer at the slider volumes', async () => {
  const { env, settings } = setUp();
  settings.setMuted(false);
  await flush(); // the second copy's silent unlock play ends
  assert.equal(env.contexts.length, 1);
  const ctx = ctxOf(env);
  assert.equal(master(ctx).gain.value, 1);
  assert.deepEqual(channels(ctx).map((g) => g.gain.value).sort(), [volumeGain(40) * LEVELS.music, volumeGain(60)].sort());
  assert.equal(env.audios.length, 2);
  assert.ok(env.audios.every((a) => a.src.endsWith('music.m4a')));
  assert.equal(playing(env).length, 1);
});

test('music at 0 is never downloaded', () => {
  const { env, settings } = setUp();
  settings.setVolume('music', 0); // also unmutes
  assert.equal(env.contexts.length, 1);
  assert.equal(env.audios.length, 0);
});

test('music at 0 pauses the song and resumes it', () => {
  const { env, settings } = setUp();
  settings.setMuted(false);
  const [song] = playing(env);
  settings.setVolume('music', 0);
  assert.equal(song.paused, true);
  settings.setVolume('music', 40);
  assert.equal(song.paused, false);
  assert.equal(env.audios.length, 2);
});

test('mute silences everything', async () => {
  const { env, settings } = setUp();
  settings.setMuted(false);
  await flush();
  settings.setMuted(true);
  assert.equal(master(ctxOf(env)).gain.value, 0);
  assert.equal(playing(env).length, 0);
});

test('a kept-on reload starts at the first gesture', async () => {
  const { env, settings } = setUp({ keptOn: true });
  assert.equal(settings.muted, false);
  assert.equal(env.contexts.length, 0);
  env.document.fire('pointerdown');
  await flush();
  assert.equal(env.contexts.length, 1);
  assert.equal(playing(env).length, 1);
});

test('an effect before its file loads is skipped', async () => {
  const { env, settings, sound } = setUp();
  env.held = true;
  settings.setMuted(false);
  const ctx = ctxOf(env);
  await flush(); // the files are requested and waiting to decode
  assert.doesNotThrow(() => sound.play('door'));
  assert.equal(ctx.sources.filter((s) => s.started && !s.loop).length, 0);
  env.pending.splice(0).forEach((resolve) => resolve());
  await flush();
  sound.play('door');
  const started = ctx.sources.filter((s) => s.started && !s.loop);
  assert.equal(started.length, 1);
  assert.ok(started[0].buffer.url.endsWith('door.mp3'));
  assert.equal(started[0].to.gain.value, LEVELS.door);
});

test('the next copy starts 10 s before the end', async () => {
  const { env, settings } = setUp();
  settings.setMuted(false);
  await flush();
  const [first, second] = env.audios;
  assert.equal(first.paused, false);
  first.duration = 100;
  first.currentTime = 89;
  first.fire('timeupdate');
  assert.equal(second.paused, true);
  first.currentTime = 90;
  first.fire('timeupdate');
  assert.equal(second.paused, false);
  assert.equal(second.currentTime, 0);
  const ctx = ctxOf(env);
  const fade = ctx.gains.find((g) => g.gain.events.some((e) => e[0] === 'ramp'));
  assert.deepEqual(fade.gain.events.at(-1), ['ramp', 1, ctx.currentTime + LOOP_FADE]);
});

test('a hidden tab suspends the sound', () => {
  const { env, settings } = setUp();
  settings.setMuted(false);
  env.document.hidden = true;
  env.document.fire('visibilitychange');
  assert.deepEqual(ctxOf(env).calls, ['suspend']);
  env.document.hidden = false;
  env.document.fire('visibilitychange');
  assert.deepEqual(ctxOf(env).calls, ['suspend', 'resume']);
});

test('the hum fades with the museum', async () => {
  const { env, settings, sound } = setUp();
  settings.setMuted(false);
  await flush();
  const ctx = ctxOf(env);
  const humSource = ctx.sources.find((s) => s.loop);
  assert.ok(humSource?.started, 'the hum loops');
  const humGain = humSource.to;
  sound.setInMuseum(true);
  assert.equal(humGain.gain.target, LEVELS.hum);
  sound.setInMuseum(false);
  assert.equal(humGain.gain.target, 0);
});

test('a gesture that cannot unlock audio is retried at the next one', () => {
  const { env } = setUp({ keptOn: true });
  env.rejectPlay = true; // e.g. Esc: browsers do not count it
  env.document.fire('keydown');
  const [song] = env.audios;
  assert.equal(song.paused, true);
  env.rejectPlay = false;
  env.document.fire('click');
  assert.equal(song.paused, false);
});

test('the second copy is unlocked during the unmute click, silently', async () => {
  // Safari only lets an <audio> play later if its first play came from a click.
  const { env, settings } = setUp();
  settings.setMuted(false);
  const [, second] = env.audios;
  assert.equal(second.plays, 1);
  await flush();
  assert.equal(second.paused, true);
  const ctx = ctxOf(env);
  const secondGain = ctx.media.find((m) => m.el === second).to;
  assert.equal(secondGain.gain.value, 0, 'its gain is 0 until the crossfade');
});

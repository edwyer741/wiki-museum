import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSoundSettings, snapVolume, rememberSoundOn } from '../src/sound-settings.js';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('opens muted with default volumes', () => {
  const s = createSoundSettings(fakeStorage());
  assert.equal(s.muted, true);
  assert.equal(s.sfx, 60);
  assert.equal(s.music, 40);
});

test('opens muted even after being unmuted', () => {
  const storage = fakeStorage();
  createSoundSettings(storage).setMuted(false);
  assert.equal(createSoundSettings(storage).muted, true);
});

test('remembers volumes', () => {
  const storage = fakeStorage();
  const s = createSoundSettings(storage);
  s.setVolume('sfx', 80);
  s.setVolume('music', 0);
  const again = createSoundSettings(storage);
  assert.equal(again.sfx, 80);
  assert.equal(again.music, 0);
});

test('snaps to stops', () => {
  assert.equal(snapVolume(37), 40);
  assert.equal(snapVolume(-5), 0);
  assert.equal(snapVolume(130), 100);
  assert.equal(snapVolume('60'), 60);
});

test('moving a volume unmutes', () => {
  const s = createSoundSettings(fakeStorage());
  s.setVolume('music', 20);
  assert.equal(s.muted, false);
});

test('broken saved values fall back', () => {
  const storage = fakeStorage();
  storage.setItem('wikiMuseum.sound', 'not json');
  let s = createSoundSettings(storage);
  assert.equal(s.sfx, 60);
  assert.equal(s.music, 40);
  storage.setItem('wikiMuseum.sound', '{"sfx":"loud","music":37}');
  s = createSoundSettings(storage);
  assert.equal(s.sfx, 60);
  assert.equal(s.music, 40);
});

test('onChange fires', () => {
  const s = createSoundSettings(fakeStorage());
  let calls = 0;
  s.onChange(() => calls++);
  s.setMuted(false);
  s.setVolume('sfx', 20);
  assert.equal(calls, 2);
});

test('sound stays on after a reload the game asked for', () => {
  const session = fakeStorage();
  rememberSoundOn(session, { muted: false });
  assert.equal(createSoundSettings(fakeStorage(), session).muted, false);
});
test('the note is used once', () => {
  const session = fakeStorage();
  rememberSoundOn(session, { muted: false });
  createSoundSettings(fakeStorage(), session);
  assert.equal(createSoundSettings(fakeStorage(), session).muted, true);
});
test('muted sound leaves no note', () => {
  const session = fakeStorage();
  rememberSoundOn(session, { muted: true });
  assert.equal(createSoundSettings(fakeStorage(), session).muted, true);
});
test('without a session it opens muted as before', () => {
  assert.equal(createSoundSettings(fakeStorage()).muted, true);
});

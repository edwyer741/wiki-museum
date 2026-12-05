import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document, Event } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { bindSoundBox, openLeaveBox } = await import('../src/panels.js');
const { createSoundSettings } = await import('../src/sound-settings.js');

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

const $ = (sel) => document.querySelector(sel);
const click = (el) => el.dispatchEvent(new Event('click', { bubbles: true }));
const pct = (id) => $(`#${id}`).parentNode.querySelector('.pct').textContent;

// Clicks that reach the pause screen would lock the mouse.
let pauseClicks = 0;
$('#start-screen').addEventListener('click', () => pauseClicks++);

const settings = createSoundSettings(fakeStorage());
bindSoundBox(document, settings);

test('opens showing muted', () => {
  assert.equal($('#mute').textContent, '🔇 Sound off');
  assert.equal($('#sfx-volume').value, '60');
  assert.equal(pct('sfx-volume'), '60%');
  assert.equal($('#sound-box').classList.contains('muted'), true);
});

test('mute button toggles', () => {
  click($('#mute'));
  assert.equal($('#mute').textContent, '🔊 Sound on');
  assert.equal($('#sound-box').classList.contains('muted'), false);
  assert.equal(settings.muted, false);
  settings.setMuted(true);
  assert.equal($('#mute').textContent, '🔇 Sound off');
});

test('slider input sets the volume and unmutes', () => {
  const slider = $('#music-volume');
  slider.value = '80';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
  assert.equal(settings.music, 80);
  assert.equal(settings.muted, false);
  assert.equal(pct('music-volume'), '80%');
});

test("clicks in the sound box don't reach the pause screen", () => {
  pauseClicks = 0;
  click($('#mute'));
  click($('#sfx-volume'));
  assert.equal(pauseClicks, 0);
});

const prompt = { title: 'Leave this race?', line: 'Your time and route will be lost.' };

test('leave box shows the prompt', () => {
  openLeaveBox(prompt, { onLeave() {} });
  assert.equal($('#leave-box').classList.contains('hidden'), false);
  assert.equal($('.leave-title').textContent, 'Leave this race?');
  assert.equal($('.leave-line').textContent, 'Your time and route will be lost.');
});

test('keep racing closes without leaving', () => {
  let left = 0;
  openLeaveBox(prompt, { onLeave: () => left++ });
  click($('#leave-cancel'));
  assert.equal($('#leave-box').classList.contains('hidden'), true);
  assert.equal(left, 0);
});

test('Esc keeps racing', () => {
  let left = 0;
  openLeaveBox(prompt, { onLeave: () => left++ });
  const esc = new Event('keydown', { bubbles: true });
  esc.key = 'Escape';
  document.dispatchEvent(esc);
  assert.equal($('#leave-box').classList.contains('hidden'), true);
  assert.equal(left, 0);
});

test('leave race leaves', () => {
  let left = 0;
  openLeaveBox(prompt, { onLeave: () => left++ });
  click($('#leave-confirm'));
  assert.equal(left, 1);
});

test("clicks in the leave box don't reach the pause screen", () => {
  openLeaveBox(prompt, { onLeave() {} });
  pauseClicks = 0;
  click($('#leave-box'));
  click($('#leave-cancel'));
  assert.equal(pauseClicks, 0);
});

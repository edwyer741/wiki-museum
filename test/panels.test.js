import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document, Event } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { bindSoundBox, openLeaveBox, bindClickSounds, bindOptionsBox } = await import('../src/panels.js');
const { createOptions } = await import('../src/options.js');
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
const options = createOptions(fakeStorage());
bindOptionsBox(document, options);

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

// Menu clicks.
const clickSounds = [];
bindClickSounds(document, (name) => clickSounds.push(name));
test('buttons on the screens click', async () => {
  // (#mute, the leave box and the race setup stop clicks from bubbling; the capture-phase
  // listener hears them first in a browser, which linkedom doesn't model:
  // see the next test, and the browser check.)
  for (const id of ['start-race', 'leave-race', 'new-race']) {
    clickSounds.length = 0;
    click($(`#${id}`));
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(clickSounds, ['click'], id);
  }
});
test('the click listener hears clicks before anything can stop them', () => {
  const added = [];
  bindClickSounds({ addEventListener: (type, fn, capture) => added.push([type, capture]) }, () => {});
  assert.deepEqual(added, [['click', true]]);
});
test('the pause screen itself and the sliders make no click', async () => {
  clickSounds.length = 0;
  click($('#start-screen'));
  click($('#sfx-volume'));
  assert.deepEqual(clickSounds, []);
});
test('the music credit is on every screen', () => {
  const credits = [...document.querySelectorAll('.credit')];
  assert.ok(credits.length >= 2);
  for (const credit of credits) {
    assert.ok(credit.textContent.includes('Kevin MacLeod'));
    const links = [...credit.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    assert.ok(links.includes('https://incompetech.com/'));
    assert.ok(links.includes('https://creativecommons.org/licenses/by/4.0/'));
  }
});
test('the click plays after the button has done its job', async () => {
  // In a browser the capture listener runs before the button's own handler,
  // so the click waits a moment: the click that turns sound on is heard.
  let listener;
  bindClickSounds({ addEventListener: (type, fn) => (listener = fn) }, (name) => played.push(name));
  const played = [];
  listener({ target: $('#mute') });
  await Promise.resolve(); // (a real click runs microtasks between listeners)
  assert.deepEqual(played, [], 'not yet');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(played, ['click']);
});

// The options box.
test('options box shows the starting settings', () => {
  assert.equal($('#sensitivity').value, '5');
  assert.equal(pct('sensitivity'), '5');
  assert.equal($('#fov').value, '70');
  assert.equal(pct('fov'), '70°');
  assert.equal($('#head-bob').textContent, 'Head bob: on');
  assert.equal($('#invert').textContent, 'Invert mouse: off');
});
test('options inputs change the settings', () => {
  $('#fov').value = '85';
  $('#fov').dispatchEvent(new Event('input'));
  assert.equal(options.fov, 85);
  assert.equal(pct('fov'), '85°');
  $('#sensitivity').value = '7';
  $('#sensitivity').dispatchEvent(new Event('input'));
  assert.equal(options.sensitivity, 7);
  click($('#head-bob'));
  assert.equal(options.headBob, false);
  assert.equal($('#head-bob').textContent, 'Head bob: off');
  click($('#invert'));
  assert.equal($('#invert').textContent, 'Invert mouse: on');
});
test("clicks in the options box don't reach the pause screen", () => {
  const before = pauseClicks;
  click($('#head-bob'));
  click($('#options-box'));
  click($('#fov'));
  click($('#corner-boxes')); // the gap between the two boxes
  assert.equal(pauseClicks, before);
});
test('the options box sits above the sound box', () => {
  const boxes = [...document.querySelectorAll('#options-box, #sound-box')];
  assert.deepEqual(boxes.map((b) => b.id), ['options-box', 'sound-box']);
});
test('option buttons click', async () => {
  // (The box stops clicks from bubbling, as the sound box does, so call the
  // capture listener directly: see 'the click plays after the button…'.)
  let listener;
  const played = [];
  bindClickSounds({ addEventListener: (type, fn) => (listener = fn) }, (name) => played.push(name));
  listener({ target: $('#invert') });
  listener({ target: $('#head-bob') });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(played, ['click', 'click']);
});

// Give up.
test('the leave box can say Give up', () => {
  openLeaveBox({ title: 'Give up?', line: 'x', confirm: 'Give up' }, { onLeave() {} });
  assert.equal($('#leave-confirm').textContent, 'Give up');
  click($('#leave-cancel'));
  openLeaveBox({ title: 'Leave this race?', line: 'y' }, { onLeave() {} });
  assert.equal($('#leave-confirm').textContent, 'Leave race');
  click($('#leave-cancel'));
});
test('the results screen has a goal line and the pause screen a Give up button', () => {
  assert.ok($('#win .win-goal-line'));
  assert.equal($('#give-up').textContent, 'Give up');
  assert.ok($('#give-up').classList.contains('hidden'));
});

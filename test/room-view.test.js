import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const {
  pairLine, countLine, playerItems, statusLine, showJoin, showWaiting,
  showHostRoom, startLabel, showCountdown, showRoomMessage, hideRoom, ROOM_TEXT,
} = await import('../src/room-view.js');

const $ = (s) => document.querySelector(s);
const P = (id, name, extra = {}) => ({ id, name, host: false, inRace: false, status: 'waiting', ...extra });
const snap = (players, race = { start: 'Tea', goal: 'Coffee' }) => ({ race, players });
const three = () => snap([P('a', 'Ed', { host: true }), P('b', 'Sam'), P('c', 'Kim')]);

test('pairLine', () => {
  assert.equal(pairLine({ start: 'Nintendo', goal: 'Corazon Aquino', level: 'medium' }), 'Nintendo → Corazon Aquino · Medium');
  assert.equal(pairLine({ start: 'Tea', goal: 'Coffee' }), 'Tea → Coffee');
  assert.equal(pairLine(null), '');
});

test('countLine', () => {
  assert.equal(countLine(three()), 'Players (3/8)');
});

test('playerItems marks the host and me', () => {
  assert.deepEqual(playerItems(three(), 'b'), [
    { id: 'a', text: 'Ed (host)', host: true, me: false },
    { id: 'b', text: 'Sam', host: false, me: true },
    { id: 'c', text: 'Kim', host: false, me: false },
  ]);
});

test('statusLine', () => {
  assert.equal(statusLine(snap(three().players, null), 'b'), 'Waiting for Ed to pick a race…');
  assert.equal(statusLine(three(), 'b'), 'Waiting for Ed to start…');
  const racing = snap([P('a', 'Ed', { host: true, inRace: true, status: 'racing' }), P('b', 'Sam')]);
  assert.equal(statusLine(racing, 'b'), "A race is on. You'll join the next one.");
  // Racing on this page: the start line. Not racing here (a reopened link mid-race): the race is on.
  assert.equal(statusLine(racing, 'a', { racingHere: true }), 'Waiting for Ed to start…');
  assert.equal(statusLine(racing, 'a'), "A race is on. You'll join the next one.");
  assert.equal(statusLine(snap([P('b', 'Sam')], null), 'b'), 'Waiting for the host to pick a race…');
});

test('ROOM_TEXT copy', () => {
  assert.equal(ROOM_TEXT.removed, 'You were removed from this race night.');
  assert.equal(ROOM_TEXT.full, 'The room is full (8 players).');
  assert.equal(ROOM_TEXT.badName, 'Pick a name of 1 to 20 letters.');
});

test('a name with HTML in it is shown as text, everywhere', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const s = snap([P('a', 'Ed', { host: true }), P('b', evil)]);
  showWaiting(s, 'a');
  showHostRoom(s, 'a', { invite: 'https://x/y', onRemove() {}, onRename() {} });
  assert.equal(document.querySelectorAll('#waiting img, #room-host img').length, 0);
  assert.ok($('.waiting-players').textContent.includes(evil));
  assert.ok($('.room-players').textContent.includes(evil));
});

test("the host's list has Remove beside every friend, not the host", () => {
  const removed = [];
  showHostRoom(three(), 'a', { invite: null, onRemove: (id) => removed.push(id), onRename() {} });
  const btns = document.querySelectorAll('.room-players button');
  assert.equal(btns.length, 2);
  btns[0].click();
  assert.deepEqual(removed, ['b']);
  assert.equal($('#room-host').classList.contains('hidden'), false);
});

test('the host name box renames on change', () => {
  const names = [];
  showHostRoom(three(), 'a', { invite: null, onRemove() {}, onRename: (n) => names.push(n) });
  const input = $('#host-name-input');
  assert.equal(input.value, 'Ed');
  input.value = '  Eddy ';
  input.dispatchEvent(new document.defaultView.Event('change'));
  input.value = '   ';
  input.dispatchEvent(new document.defaultView.Event('change'));
  assert.deepEqual(names, ['Eddy']);
});

test('the invite waits, then can be copied', () => {
  showHostRoom(three(), 'a', { invite: null, onRemove() {}, onRename() {} });
  assert.equal($('.invite-line').textContent, 'Opening the invite link…');
  assert.equal($('#copy-invite').disabled, true);
  showHostRoom(three(), 'a', { invite: 'https://x.example/', onRemove() {}, onRename() {} });
  assert.equal($('.invite-line').textContent, 'https://x.example/');
  assert.equal($('#copy-invite').disabled, false);
});

test('join needs a name', () => {
  const got = [];
  showJoin({ name: '', note: 'hello', onJoin: (n) => got.push(n) });
  assert.equal($('#waiting').classList.contains('hidden'), false);
  assert.equal($('#join-form').classList.contains('hidden'), false);
  assert.equal($('#waiting-note').textContent, 'hello');
  $('#name-input').value = '   ';
  $('#join-btn').click();
  assert.deepEqual(got, []);
  $('#name-input').value = '  Sam ';
  $('#join-btn').click();
  assert.deepEqual(got, ['Sam']);
});

test('showWaiting hides the join form and fills the list', () => {
  showWaiting(three(), 'b');
  assert.equal($('#join-form').classList.contains('hidden'), true);
  assert.equal($('.waiting-pair').textContent, 'Tea → Coffee');
  assert.equal($('.waiting-players').textContent, 'Players (3/8) Ed (host) · Sam · Kim'.replace('Players (3/8) ', ''));
  assert.equal(document.querySelectorAll('.waiting-players span.me').length, 1);
  assert.equal($('.waiting-status').textContent, 'Waiting for Ed to start…');
});

test('rename row appears only with onRename, and only fires on a new name', async () => {
  showWaiting(three(), 'b');
  assert.equal($('#rename-row').classList.contains('hidden'), true);
  const names = [];
  showWaiting(three(), 'b', { name: 'Sam', onRename: (n) => names.push(n) });
  assert.equal($('#rename-row').classList.contains('hidden'), false);
  assert.equal($('#rename-input').value, 'Sam');
  $('#rename-btn').click();
  $('#rename-input').value = '   ';
  $('#rename-btn').click();
  $('#rename-input').value = ' Samu ';
  $('#rename-btn').click();
  assert.deepEqual(names, ['Samu']);
  await new Promise((r) => setImmediate(r)); // the rename has answered: the row opens again
  $('#rename-input').value = 'Zed';
  const ev = new document.defaultView.Event('keydown');
  ev.key = 'Enter';
  $('#rename-input').dispatchEvent(ev);
  assert.deepEqual(names, ['Samu', 'Zed']);
  showWaiting(three(), 'b');
  assert.equal($('#rename-row').classList.contains('hidden'), true);
});

test('showRoomMessage with hideJoin hides the join form', () => {
  showJoin({ name: '', onJoin() {} });
  showRoomMessage(ROOM_TEXT.removed);
  assert.equal($('#waiting-note').textContent, ROOM_TEXT.removed);
  assert.equal($('#join-form').classList.contains('hidden'), false);
  showRoomMessage(ROOM_TEXT.removed, { hideJoin: true });
  assert.equal($('#join-form').classList.contains('hidden'), true);
  showRoomMessage(null);
  assert.equal($('#waiting-note').textContent, '');
});

test('the countdown shows the number and hides at null; hideRoom hides both', () => {
  showCountdown(3);
  assert.equal($('#countdown').textContent, '3');
  assert.equal($('#countdown').classList.contains('hidden'), false);
  showCountdown(null);
  assert.equal($('#countdown').classList.contains('hidden'), true);
  showCountdown(2);
  showRoomMessage('x');
  hideRoom();
  assert.equal($('#countdown').classList.contains('hidden'), true);
  assert.equal($('#waiting').classList.contains('hidden'), true);
});

const enter = (el) => { const ev = new document.defaultView.Event('keydown'); ev.key = 'Enter'; el.dispatchEvent(ev); };

test('join: two rapid clicks or held Enter send one join until it answers; the form stays shut after', async () => {
  const got = [];
  let finish;
  showJoin({ name: 'Sam', onJoin: (n) => { got.push(n); return new Promise((r) => { finish = r; }); } });
  $('#join-btn').click();
  $('#join-btn').click();
  enter($('#name-input'));
  assert.deepEqual(got, ['Sam']);
  assert.equal($('#join-btn').disabled, true);
  assert.equal($('#name-input').disabled, true);
  finish();
  await new Promise((r) => setImmediate(r));
  // joined, the first snapshot not here yet: still not clickable
  $('#join-btn').click();
  assert.deepEqual(got, ['Sam']);
  assert.equal($('#join-btn').disabled, true);
  // an error brings the form back (main shows it again), usable
  showJoin({ name: 'Sam', note: 'busy', onJoin: (n) => { got.push(n); } });
  assert.equal($('#join-btn').disabled, false);
  assert.equal($('#name-input').disabled, false);
  $('#join-btn').click();
  assert.deepEqual(got, ['Sam', 'Sam']);
});

test('join: a join that throws opens the form again', async () => {
  const got = [];
  showJoin({ name: 'Sam', onJoin: (n) => { got.push(n); return Promise.reject(new Error('x')); } });
  $('#join-btn').click();
  await new Promise((r) => setImmediate(r));
  assert.equal($('#join-btn').disabled, false);
  $('#join-btn').click();
  assert.deepEqual(got, ['Sam', 'Sam']);
});

test('Change name: one rename at a time, even across redraws, then usable again', async () => {
  const names = [];
  let finish;
  const onRename = (n) => { names.push(n); return new Promise((r) => { finish = r; }); };
  showWaiting(three(), 'b', { name: 'Sam', onRename });
  $('#rename-input').value = 'Samu';
  $('#rename-btn').click();
  $('#rename-btn').click();
  enter($('#rename-input'));
  assert.deepEqual(names, ['Samu']);
  assert.equal($('#rename-btn').disabled, true);
  assert.equal($('#rename-input').disabled, true);
  showWaiting(three(), 'b', { name: 'Sam', onRename }); // a snapshot arrives meanwhile
  assert.equal($('#rename-btn').disabled, true);
  $('#rename-input').value = 'Other';
  $('#rename-btn').click();
  assert.deepEqual(names, ['Samu']);
  finish();
  await new Promise((r) => setImmediate(r));
  showWaiting(three(), 'b', { name: 'Samu', onRename });
  assert.equal($('#rename-btn').disabled, false);
  assert.equal($('#rename-input').disabled, false);
  $('#rename-input').value = 'Zed';
  $('#rename-btn').click();
  assert.deepEqual(names, ['Samu', 'Zed']);
  finish();
  await new Promise((r) => setImmediate(r));
});

test('removed: the rename row goes too, so one click cannot seat the player again', () => {
  const names = [];
  showWaiting(three(), 'b', { name: 'Sam', onRename: (n) => names.push(n) });
  assert.equal($('#rename-row').classList.contains('hidden'), false);
  showRoomMessage(ROOM_TEXT.removed, { hideJoin: true });
  assert.equal($('#rename-row').classList.contains('hidden'), true);
  assert.equal($('#join-form').classList.contains('hidden'), true);
});

test("the Start button counts who's still racing", () => {
  const R = (id, status, inRace = true) => P(id, id, { inRace, status });
  assert.equal(startLabel(snap([R('a', 'waiting', false)])), 'Start race for everyone');
  assert.equal(startLabel(snap([R('a', 'racing'), R('b', 'left')])), 'Start race for everyone (2 still racing)');
  assert.equal(startLabel(snap([R('a', 'racing')])), 'Start race for everyone (1 still racing)');
  assert.equal(startLabel(snap([R('a', 'finished'), R('b', 'gave up'), R('c', 'racing', false)])), 'Start race for everyone');
  const s = snap([P('a', 'Ed', { host: true, inRace: true, status: 'racing' })]);
  showHostRoom(s, 'a', { invite: 'x', onRemove() {}, onRename() {} });
  assert.equal($('#start-race').textContent, startLabel(s));
});

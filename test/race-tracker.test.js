import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { trackerRows, newNotices, showTracker, hideTracker, showNotice, trackerNote } = await import('../src/race-tracker.js');

const $ = (s) => document.querySelector(s);
const P = (id, name, extra = {}) => ({ id, name, host: false, inRace: true, status: 'racing', article: null, trips: 0, time: null, ...extra });
const race = { start: 'Tea', goal: 'Coffee' };
const snap = (players) => ({ race, players });

test('rows: others in the race only, with where they are', () => {
  const s = snap([
    P(1, 'Me'),
    P(2, 'Sam', { article: 'Octopus', trips: 3 }),
    P(3, 'Kim', { status: 'finished', time: 252000, trips: 4 }),
    P(4, 'Max', { status: 'gave up', trips: 2, time: 90000 }),
    P(5, 'Lee', { status: 'left' }),
    P(6, 'Ann', { inRace: false, status: 'waiting' }),
  ]);
  const rows = trackerRows(s, 1);
  assert.deepEqual(rows.map((r) => r.name), ['Sam', 'Kim', 'Max', 'Lee']);
  assert.deepEqual(rows.map((r) => r.id), [2, 3, 4, 5]);
  assert.deepEqual(rows.map((r) => r.detail), [
    'Octopus · 3 trips', 'Finished · 4:12 · 4 trips', 'Gave up · 2 trips', 'Left',
  ]);
  assert.equal(trackerRows(snap([P(2, 'Sam')]), 1)[0].detail, 'Tea · 0 trips');
});

test('notices: each finish or give-up once', () => {
  const before = snap([P(1, 'Me'), P(2, 'Kim', { article: 'X', trips: 1 })]);
  const after = snap([P(1, 'Me'), P(2, 'Kim', { status: 'finished', time: 252000, trips: 4 })]);
  assert.deepEqual(newNotices(before, after, 1), ['Kim finished in 4:12!']);
  assert.deepEqual(newNotices(after, after, 1), []);
  assert.deepEqual(newNotices(null, after, 1), []);
  const mine = snap([P(1, 'Me', { status: 'finished', time: 1000 }), P(2, 'Kim')]);
  assert.deepEqual(newNotices(before, mine, 1), []);
  const two = snap([P(1, 'Me'), P(2, 'Kim', { status: 'finished', time: 252000 }), P(3, 'Max', { status: 'gave up', time: 5 })]);
  const prev3 = snap([P(1, 'Me'), P(2, 'Kim'), P(3, 'Max')]);
  assert.deepEqual(newNotices(prev3, two, 1), ['Kim finished in 4:12!', 'Max gave up.']);
});

test('titles and names that look like HTML stay text', () => {
  const name = '<img src=x onerror=alert(1)>';
  const art = '<b>Bold</b>';
  showTracker(trackerRows(snap([P(1, 'Me'), P(2, name, { article: art })]), 1));
  assert.equal($('#players').querySelector('b'), null);
  assert.equal($('#players').querySelector('img'), null);
  assert.ok($('#players').textContent.includes(name));
  assert.ok($('#players').textContent.includes(art));
  showNotice('<img src=x> finished in 1:00!');
  assert.equal($('#notices').querySelector('img'), null);
});

test('showTracker is idempotent and an empty list hides the corner', () => {
  const rows = [{ id: 2, name: 'Sam', detail: 'Tea · 0 trips' }];
  showTracker(rows); showTracker(rows);
  assert.equal($('#players').querySelectorAll('.player-row').length, 1);
  assert.equal($('#players').classList.contains('hidden'), false);
  showTracker([]);
  assert.equal($('#players').classList.contains('hidden'), true);
  assert.equal($('#players').querySelectorAll('.player-row').length, 0);
});

test('notices fade after 6 s and at most 3 show', () => {
  hideTracker();
  $('#notices').textContent = '';
  const calls = [];
  const later = (fn, ms) => calls.push({ fn, ms });
  for (const t of ['a', 'b', 'c', 'd']) showNotice(t, { later });
  assert.equal($('#notices').querySelectorAll('.notice').length, 3);
  assert.deepEqual([...$('#notices').querySelectorAll('.notice')].map((n) => n.textContent), ['b', 'c', 'd']);
  assert.equal(calls[0].ms, 6000);
  calls[1].fn();
  assert.deepEqual([...$('#notices').querySelectorAll('.notice')].map((n) => n.textContent), ['c', 'd']);
  calls[0].fn(); // already removed: must not throw
  hideTracker();
  assert.equal($('#notices').classList.contains('hidden'), true);
});

test('long names are cut, not spread', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const block = (sel) => css.slice(css.indexOf(sel + ' {'), css.indexOf('}', css.indexOf(sel + ' {')));
  assert.match(block('.player-name'), /text-overflow: ellipsis/);
  assert.match(block('.player-detail'), /text-overflow: ellipsis/);
  assert.match(block('#players'), /max-width/);
});

test('the tracker is never taller than half the screen, so it cannot cover the aim box', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const start = css.indexOf('#players {');
  const rule = css.slice(start, css.indexOf('}', start));
  assert.match(rule, /max-height: calc\(50vh - 60px\)/);
  assert.match(rule, /overflow: hidden/);
});

test('notices sit in the bottom-right corner, clear of the aim box', () => {
  const css = readFileSync('src/style.css', 'utf8');
  const start = css.indexOf('#notices {');
  const rule = css.slice(start, css.indexOf('}', start));
  assert.match(rule, /bottom:\s*16px/);
  assert.match(rule, /right:\s*16px/);
  assert.doesNotMatch(rule, /\btop:/);
});

test('notices lift above the corner boxes while paused', async () => {
  const { noticesBottom } = await import('../src/race-tracker.js');
  assert.equal(noticesBottom({ paused: true, cornerTop: 400, viewHeight: 600 }), '208px');
  assert.equal(noticesBottom({ paused: false, cornerTop: 400, viewHeight: 600 }), '');
  assert.equal(noticesBottom({ paused: true, cornerTop: undefined, viewHeight: 600 }), '');
});

test("the corner's note", () => {
  const box = $('#players');
  trackerNote('Lost the connection to the host.');
  assert.equal(box.classList.contains('hidden'), false);
  assert.equal(box.textContent, 'Lost the connection to the host.');
  showTracker([{ id: 2, name: 'Sam', detail: 'x' }]);
  assert.equal(box.firstChild.className, 'tracker-note');
  assert.equal(box.querySelectorAll('.tracker-note').length, 1);
  assert.equal(box.querySelectorAll('.player-row').length, 1);
  trackerNote(null);
  assert.equal(box.querySelector('.tracker-note'), null);
  assert.equal(box.classList.contains('hidden'), false);
  showTracker([]);
  trackerNote('<b>hi</b>');
  assert.equal(box.querySelector('b'), null);
  assert.equal(box.textContent, '<b>hi</b>');
  trackerNote(null);
  assert.equal(box.classList.contains('hidden'), true);
});

test('tracker: a done player shows their bonus count', () => {
  const rows = trackerRows(snap([
    P(2, 'Kim', { status: 'finished', time: 252000, trips: 3, bonus: 2 }),
    P(3, 'Max', { status: 'gave up', trips: 1, bonus: 0 }),
    P(4, 'Sam', { article: 'Octopus', trips: 2, bonus: 5 }),
  ]), 1);
  assert.deepEqual(rows.map((r) => r.detail), ['Finished · 4:12 · 3 trips · 2 bonus', 'Gave up · 1 trip', 'Octopus · 2 trips']);
});

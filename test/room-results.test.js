import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const { document } = parseHTML(readFileSync('index.html', 'utf8'));
globalThis.document = document;
const { resultRows, showResults, hideResults, resultsNote, everyoneDone, routeText, letGoOfFocus } = await import('../src/room-results.js');

const P = (id, name, extra = {}) => ({ id, name, host: false, inRace: true, status: 'racing', article: null, trips: 0, time: null, ...extra });
const snap = (players) => ({ race: { start: 'Tea', goal: 'Coffee' }, players });

test('results: order and wording', () => {
  const s = snap([
    P(1, 'Ann', { status: 'finished', time: 300000, trips: 4 }),
    P(2, 'me'),
    P(3, 'Sam', { status: 'finished', time: 252000, trips: 3 }),
    P(4, 'Riley', { status: 'gave up', trips: 2 }),
    P(5, 'Max', { status: 'left' }),
    P(6, 'Lee', { inRace: false, status: 'waiting' }),
  ]);
  const rows = resultRows(s, 2);
  assert.deepEqual(rows.map((r) => [r.place, r.name, r.detail]), [
    ['1.', 'Sam', '4:12 · 3 trips'],
    ['2.', 'Ann', '5:00 · 4 trips'],
    ['–', 'me (you)', 'racing'],
    ['–', 'Riley', 'gave up · 2 trips'],
    ['–', 'Max', 'left'],
  ]);
});

test('results: equal times share a place', () => {
  const s = snap([
    P(1, 'A', { status: 'finished', time: 60000, trips: 1 }),
    P(2, 'B', { status: 'finished', time: 70000, trips: 1 }),
    P(3, 'C', { status: 'finished', time: 60000, trips: 1 }),
  ]);
  assert.deepEqual(resultRows(s, 9).map((r) => [r.place, r.name]), [['1.', 'A'], ['1.', 'C'], ['3.', 'B']]);
});

test('results: names stay text', () => {
  const evil = '<img src=x onerror=alert(1)>';
  showResults(resultRows(snap([P(1, evil)]), 9));
  const box = document.getElementById('room-results');
  assert.equal(box.querySelector('img'), null);
  assert.ok(box.textContent.includes(evil));
  assert.equal(box.classList.contains('hidden'), false);
  assert.equal(box.querySelectorAll('li').length, 1);
  assert.equal(box.querySelectorAll('li > span').length, 3);
  hideResults();
  assert.equal(box.classList.contains('hidden'), true);
});

// The players corner is hidden on the win screen, so a lost connection is
// said at the top of the results instead.
const notes = () => document.querySelectorAll('#room-results .results-note');

test('results note: shows at the top, survives showResults, null removes it', () => {
  resultsNote('Lost the connection to the host.');
  assert.equal(notes().length, 1);
  const box = document.getElementById('room-results');
  assert.equal(box.firstElementChild.className, 'results-note');
  assert.equal(notes()[0].textContent, 'Lost the connection to the host.');
  showResults([{ place: '1.', name: 'Ann', detail: '1:00 · 1 trip' }]);
  assert.equal(notes().length, 1);
  resultsNote('Again.');
  assert.equal(notes().length, 1); // a single line, replaced
  assert.equal(notes()[0].textContent, 'Again.');
  resultsNote(null);
  assert.equal(notes().length, 0);
  resultsNote(null); // nothing to remove: fine
  assert.equal(notes().length, 0);
});

test('results note: HTML-looking text stays text', () => {
  resultsNote('<img src=x onerror=alert(1)>');
  assert.equal(notes()[0].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(document.querySelector('#room-results img'), null);
  resultsNote(null);
});

test('results: bonus counts after done players', () => {
  const rows = resultRows(snap([P(1, 'Sam', { status: 'finished', time: 252000, trips: 3, bonus: 2 }), P(2, 'Ana', { status: 'gave up', trips: 1, bonus: 1 }), P(3, 'Bo', { bonus: 0 })]), 9);
  assert.equal(rows[0].detail, '4:12 · 3 trips · 2 bonus');
  assert.equal(rows[2].detail, 'gave up · 1 trip · 1 bonus');
  assert.equal(rows[1].detail, 'racing');
});

test('everyoneDone: nobody in the race still racing', () => {
  assert.equal(everyoneDone(snap([P(1, 'A', { status: 'finished', time: 1 }), P(2, 'B', { status: 'left' })])), true);
  assert.equal(everyoneDone(snap([P(1, 'A', { status: 'finished', time: 1 }), P(2, 'B')])), false);
  assert.equal(everyoneDone(snap([P(1, 'A', { status: 'gave up' }), P(2, 'B', { inRace: false, status: 'waiting' })])), true);
  assert.equal(everyoneDone(snap([])), false);
  assert.equal(everyoneDone(null), false);
});

test('results: drawn into the pause box too; the note goes in both', () => {
  const pause = document.getElementById('pause-results');
  showResults([{ id: 1, place: '1.', name: 'Sam', detail: '0:10 · 1 trip' }], pause);
  assert.equal(pause.querySelectorAll('li').length, 1);
  assert.equal(pause.classList.contains('hidden'), false);
  resultsNote('Lost');
  assert.equal(document.querySelectorAll('.room-results .results-note').length, 2);
  resultsNote(null);
  assert.equal(document.querySelectorAll('.results-note').length, 0);
  hideResults(pause);
  assert.equal(pause.classList.contains('hidden'), true);
});

// --- routes ---------------------------------------------------------------
const pauseBox = () => document.getElementById('pause-results');
const liFor = (box, name) => [...box.querySelectorAll('li')].find((li) => li.querySelector('.result-name').textContent.includes(name));

test('routeText: arrows, and the rest counted', () => {
  assert.equal(routeText(['Octopus', 'Squid'], 0), 'Octopus → Squid');
  assert.equal(routeText(['A', 'B'], 50), 'A → B … and 50 more');
});

test('results: rows carry routes for done players only', () => {
  const rows = resultRows(snap([
    P(1, 'Ann', { status: 'finished', time: 1000, trips: 1, route: ['Tea', 'Coffee'], routeMore: 0 }),
    P(2, 'Sam', { route: null, routeMore: 0 }),
  ]), 99);
  assert.deepEqual(rows[0].route, ['Tea', 'Coffee']);
  assert.equal(rows[0].more, 0);
  assert.equal(rows[1].route, null);
});

test("results: a done player's name is a button that opens the route", () => {
  const box = pauseBox();
  showResults(resultRows(snap([
    P(1, 'Ann', { status: 'finished', time: 1000, trips: 1, route: ['Tea', 'Coffee'], routeMore: 0 }),
    P(2, 'Sam', { route: null, routeMore: 0 }),
  ]), 99), box);
  const ann = liFor(box, 'Ann');
  const button = ann.querySelector('button.result-name');
  assert.ok(button);
  assert.ok(button.closest('.room-results'));
  const route = ann.querySelector('.result-route');
  assert.equal(route.textContent, 'Tea → Coffee');
  assert.ok(route.classList.contains('hidden'));
  button.click();
  assert.ok(!route.classList.contains('hidden'));
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  button.click();
  assert.ok(route.classList.contains('hidden'));
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  const sam = liFor(box, 'Sam');
  assert.equal(sam.querySelector('button'), null);
  assert.equal(sam.querySelector('.result-name').tagName, 'SPAN');
});

test('results: an open route stays open when the list redraws', () => {
  const box = pauseBox();
  const ann = P(1, 'Ann', { status: 'finished', time: 1000, trips: 1, route: ['Tea', 'Coffee'], routeMore: 0 });
  showResults(resultRows(snap([ann, P(2, 'Sam', { route: null, routeMore: 0 })]), 99), box);
  liFor(box, 'Ann').querySelector('button').click();
  showResults(resultRows(snap([ann, P(2, 'Sam', { status: 'finished', time: 2000, trips: 2, route: ['Tea', 'Milk', 'Coffee'], routeMore: 0 })]), 99), box);
  assert.ok(!liFor(box, 'Ann').querySelector('.result-route').classList.contains('hidden'));
  assert.ok(liFor(box, 'Sam').querySelector('.result-route').classList.contains('hidden'));
});

test('results: route titles stay text', () => {
  const box = pauseBox();
  showResults(resultRows(snap([P(1, 'Ann', { status: 'finished', time: 1000, trips: 1, route: ['<b>x</b>'], routeMore: 0 })]), 99), box);
  const route = liFor(box, 'Ann').querySelector('.result-route');
  assert.equal(route.textContent, '<b>x</b>');
  assert.equal(route.querySelector('b'), null);
});

test('results: letGoOfFocus drops focus from a results name', () => {
  const box = pauseBox();
  showResults(resultRows(snap([P(1, 'Ann', { status: 'finished', time: 1000, trips: 1, route: ['Tea'], routeMore: 0 })]), 99), box);
  const button = liFor(box, 'Ann').querySelector('button');
  let blurred = false;
  button.blur = () => { blurred = true; };
  letGoOfFocus(button);
  assert.equal(blurred, true);
  const other = document.createElement('button');
  let otherBlurred = false;
  other.blur = () => { otherBlurred = true; };
  letGoOfFocus(other);
  assert.equal(otherBlurred, false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomNight, declineRace, declinedRace, clearDeclined } from '../src/room-night.js';
import { ROOM_TEXT } from '../src/room-view.js';
import { newNotices } from '../src/race-tracker.js';

const RACE = { start: 'Tea', goal: 'Coffee', trips: 2, routes: 3, level: 'easy', w: null };
const P = (id, extra = {}) => ({ id, name: `P${id}`, host: id === 1, inRace: false, status: 'waiting', ...extra });

// A night with a fake client (me = id 2), a recording view, a controllable
// clock and a `later` whose callbacks the test runs by hand.
function setup({ offset = 0, at = 0, hostRoom = null, resume = false } = {}) {
  const calls = [];
  const view = {};
  for (const name of ['showWaiting', 'showHostRoom', 'showCountdown', 'hideRoom', 'showRoomMessage']) {
    view[name] = (...args) => calls.push({ name, args });
  }
  const clock = { t: at };
  const timers = [];
  const cancelled = [];
  const countdowns = [];
  const races = [];
  const raceSnaps = [];
  const resumes = [];
  const nextRaces = [];
  const raceStatuses = [];
  const client = { offset: () => offset, me: () => ({ token: 't', id: 2 }) };
  const night = createRoomNight({
    client,
    view,
    hostRoom,
    now: () => clock.t,
    later: (fn, ms) => { const h = { fn, ms }; timers.push(h); return h; },
    cancel: (h) => cancelled.push(h),
    onCountdown: (race) => countdowns.push(race),
    onRace: (race, startedAt, startsAt) => races.push({ race, startedAt, startsAt }),
    onResume: (race, startedAt, startsAt, me) => { resumes.push({ race, startedAt, startsAt, me }); return resume; },
    onNextRace: (...args) => nextRaces.push(args),
    onRaceStatus: (s) => raceStatuses.push(s),
    onRaceSnapshot: (s, prev) => raceSnaps.push({ s, prev }),
    onUnknown: () => calls.push({ name: 'onUnknown', args: [] }),
  });
  const runLast = () => timers[timers.length - 1].fn();
  const shown = () => calls.filter((c) => c.name === 'showCountdown').map((c) => c.args[0]);
  const named = (n) => calls.filter((c) => c.name === n);
  return {
    night, calls, clock, timers, cancelled, countdowns, races, raceSnaps, resumes, nextRaces, raceStatuses, runLast, shown, named,
  };
}

const snap = (version, startsAt, meExtra = {}, others = [P(1, { inRace: true })]) => ({
  version, serverNow: 0, race: RACE, startsAt, players: [...others, P(2, meExtra)],
});

test('the first snapshot only draws the room', () => {
  const t = setup({ at: 50_000 });
  t.night.handle(snap(1, 40_000, { inRace: true }));
  assert.equal(t.countdowns.length, 0);
  assert.equal(t.named('showWaiting').length, 1);
  assert.equal(t.named('showWaiting')[0].args[1], 2);
  assert.equal(t.shown().length, 0);
});

test("the host's page draws the host room box, and again when the invite arrives", () => {
  const hostRoom = { invite: null, onRemove() {}, onRename() {} };
  const t = setup({ hostRoom });
  const s = snap(1, null);
  t.night.handle(s);
  assert.equal(t.named('showWaiting').length, 0);
  const first = t.named('showHostRoom');
  assert.equal(first.length, 1);
  assert.equal(first[0].args[0], s);
  assert.equal(first[0].args[1], 2);
  assert.equal(first[0].args[2], hostRoom);
  hostRoom.invite = 'https://x.trycloudflare.com';
  t.night.redraw();
  const both = t.named('showHostRoom');
  assert.equal(both.length, 2);
  assert.equal(both[1].args[0], s);
  assert.equal(both[1].args[2].invite, 'https://x.trycloudflare.com');
});

test("Start counts down 3, 2, 1, then the race begins on the server's clock", () => {
  const t = setup({ offset: 500, at: 10_000 });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 13_500, { inRace: true, status: 'racing' }));
  assert.equal(t.countdowns.length, 1);
  assert.equal(t.countdowns[0].start, 'Tea');
  assert.equal(t.countdowns[0].goal, 'Coffee');
  assert.deepEqual(t.shown(), [3]);
  t.clock.t = 11_100;
  t.runLast();
  assert.deepEqual(t.shown(), [3, 2]);
  t.clock.t = 12_100;
  t.runLast();
  assert.deepEqual(t.shown(), [3, 2, 1]);
  assert.equal(t.races.length, 0);
  t.clock.t = 13_000;
  t.runLast();
  assert.deepEqual(t.shown(), [3, 2, 1, null]);
  assert.equal(t.named('hideRoom').length, 1);
  assert.equal(t.races.length, 1);
  assert.equal(t.races[0].race.start, 'Tea');
  assert.equal(t.races[0].startedAt, 13_000);
});

test('a start that arrives late begins at once with the clock from startsAt', () => {
  const t = setup({ offset: 0, at: 20_000 });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 18_000, { inRace: true }));
  assert.deepEqual(t.shown(), [null]);
  assert.equal(t.races.length, 1);
  assert.equal(t.races[0].startedAt, 18_000);
});

test("a race already on when you join isn't counted into", () => {
  const t = setup({ at: 30_000 });
  t.night.handle(snap(1, 25_000, {}));
  t.night.handle(snap(2, 25_000, {}));
  assert.equal(t.countdowns.length, 0);
  assert.equal(t.races.length, 0);
  assert.equal(t.named('showWaiting').length, 2);
});

test('someone who joined after Start waits for the next one', () => {
  const t = setup({ at: 10_000 });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 13_000, { inRace: false }));
  assert.equal(t.countdowns.length, 0);
  assert.equal(t.shown().length, 0);
  assert.equal(t.races.length, 0);
});

test('Start pressed twice: the countdown restarts, and only one race begins', () => {
  const t = setup({ offset: 0, at: 10_000 });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 13_000, { inRace: true }));
  const firstTimer = t.timers[t.timers.length - 1];
  t.clock.t = 11_000;
  t.night.handle(snap(3, 14_000, { inRace: true }));
  assert.ok(t.cancelled.includes(firstTimer));
  assert.equal(t.countdowns.length, 2);
  t.clock.t = 14_000;
  t.runLast();
  assert.equal(t.races.length, 1);
  assert.equal(t.races[0].startedAt, 14_000);
});

test("while racing, news doesn't redraw the room", () => {
  const t = setup({ at: 20_000 });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 19_000, { inRace: true }));
  assert.equal(t.races.length, 1);
  const before = t.named('showWaiting').length;
  t.night.handle(snap(3, 25_000, { inRace: true }));
  t.night.redraw();
  assert.equal(t.named('showWaiting').length, before);
  assert.equal(t.countdowns.length, 1);
});

test('before racing, room statuses show in the waiting room', () => {
  const t = setup({ at: 10_000 });
  t.night.handle(snap(1, null));
  assert.equal(t.night.racing(), false);
  t.night.status('lost');
  t.night.status('ok');
  t.night.status('removed');
  t.night.status('unknown');
  assert.deepEqual(t.named('showRoomMessage').map((c) => c.args), [
    [ROOM_TEXT.lost], [null], [ROOM_TEXT.removed, { hideJoin: true }],
  ]);
  assert.equal(t.named('onUnknown').length, 1);
});

test("while racing, room statuses don't touch the page", () => {
  const t = setup({ at: 20_000 });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 19_000, { inRace: true }));
  assert.equal(t.night.racing(), true);
  const before = t.calls.length;
  for (const s of ['lost', 'ok', 'unknown', 'removed']) t.night.status(s);
  assert.equal(t.calls.length, before);
});

test('reopening the link mid-race: the server counts me as racing, this page is not, so the race is on', async () => {
  const { statusLine } = await import('../src/room-view.js');
  const t = setup({ at: 50_000 });
  t.night.handle(snap(1, 40_000, { inRace: true, status: 'racing' }, [P(1, { inRace: true, status: 'racing' })]));
  const [s, meId, opts] = t.named('showWaiting')[0].args;
  assert.equal(statusLine(s, meId, opts), "A race is on. You'll join the next one.");
  assert.equal(t.countdowns.length, 0);
});

// A night already racing: the countdown at 10 s, the race begins at 13 s.
function racing() {
  const t = setup({ at: 10_000 });
  t.night.handle(snap(1, null));
  const start = snap(2, 13_000, { inRace: true, status: 'racing' });
  t.night.handle(start);
  t.clock.t = 13_000;
  t.runLast();
  return { t, start };
}

test('while racing, snapshots go to the race, with the one before', () => {
  const { t, start } = racing();
  assert.equal(t.races.length, 1);
  const showing = t.named('showWaiting').length;
  const a = snap(3, 13_000, { inRace: true, status: 'racing' });
  const b = snap(4, 13_000, { inRace: true, status: 'racing' });
  t.night.handle(a);
  t.night.handle(b);
  assert.equal(t.raceSnaps.length, 2);
  assert.equal(t.raceSnaps[0].s, a);
  assert.equal(t.raceSnaps[0].prev, start);
  assert.equal(t.raceSnaps[1].s, b);
  assert.equal(t.raceSnaps[1].prev, a);
  assert.equal(t.named('showWaiting').length, showing);
});

test('a finish right after the start is noticed', () => {
  const { t, start } = racing();
  const kim = (status) => P(5, { name: 'Kim', inRace: true, status, time: 65_000 });
  start.players.push(kim('racing'));
  const next = snap(3, 13_000, { inRace: true, status: 'racing' }, [P(1, { inRace: true }), kim('finished')]);
  t.night.handle(next);
  assert.equal(t.raceSnaps[0].prev, start);
  assert.deepEqual(newNotices(t.raceSnaps[0].prev, t.raceSnaps[0].s, 2), ['Kim finished in 1:05!']);
});

test('after you finish, snapshots keep coming', () => {
  const { t } = racing();
  for (let v = 3; v <= 5; v++) t.night.handle(snap(v, 13_000, { inRace: true, status: 'finished' }));
  assert.equal(t.raceSnaps.length, 3);
});

test('a page opened during the race steps back in', () => {
  const t = setup({ offset: 500, at: 50_000, resume: true });
  const first = snap(1, 48_500, { inRace: true, status: 'racing' }); // 2 s ago on the server clock
  t.night.handle(first);
  assert.equal(t.resumes.length, 1);
  const r = t.resumes[0];
  assert.equal(r.race.start, 'Tea');
  assert.equal(r.race.goal, 'Coffee');
  assert.equal(r.startedAt, 48_000);
  assert.equal(r.startsAt, 48_500);
  assert.equal(r.me.id, 2);
  assert.equal(r.me.inRace, true);
  assert.equal(t.named('showWaiting').length, 0);
  assert.equal(t.named('hideRoom').length, 1);
  assert.equal(t.night.racing(), true);
  assert.equal(t.races.length, 0);
  const a = snap(2, 48_500, { inRace: true, status: 'racing' });
  t.night.handle(a);
  assert.equal(t.raceSnaps.length, 1);
  assert.equal(t.raceSnaps[0].s, a);
  assert.equal(t.raceSnaps[0].prev, first);
  assert.equal(t.named('showWaiting').length, 0);
});

test('a page opened during the countdown counts down', () => {
  const t = setup({ offset: 0, at: 10_000 });
  t.night.handle(snap(1, 12_000, { inRace: true, status: 'racing' }));
  assert.equal(t.resumes.length, 0);
  assert.equal(t.countdowns.length, 1);
  assert.deepEqual(t.shown(), [2]);
  t.clock.t = 11_000;
  t.runLast();
  assert.deepEqual(t.shown(), [2, 1]);
  t.clock.t = 12_000;
  t.runLast();
  assert.deepEqual(t.shown(), [2, 1, null]);
  assert.equal(t.races.length, 1);
  assert.equal(t.races[0].startedAt, 12_000);
  assert.equal(t.races[0].startsAt, 12_000);
});

test('resume refused: the waiting room', () => {
  const t = setup({ at: 50_000, resume: false });
  t.night.handle(snap(1, 48_000, { inRace: true, status: 'racing' }));
  assert.equal(t.resumes.length, 1);
  assert.equal(t.named('showWaiting').length, 1);
  assert.equal(t.night.racing(), false);
  t.night.handle(snap(2, 48_000, { inRace: true, status: 'racing' }));
  assert.equal(t.resumes.length, 1);
  assert.equal(t.named('showWaiting').length, 2);
  t.night.handle(snap(3, 53_000, { inRace: true, status: 'racing' }));
  assert.equal(t.resumes.length, 1);
  assert.equal(t.countdowns.length, 1);
  assert.deepEqual(t.shown(), [3]);
});

test('a late joiner waits', () => {
  const t = setup({ at: 50_000, resume: true });
  t.night.handle(snap(1, 48_000, { inRace: false }));
  t.night.handle(snap(2, 48_000, { inRace: false }));
  assert.equal(t.resumes.length, 0);
  assert.equal(t.races.length, 0);
  assert.equal(t.countdowns.length, 0);
  assert.equal(t.named('showWaiting').length, 2);
});

test('next race while racing', () => {
  const { t } = racing();
  assert.equal(t.races.length, 1);
  assert.equal(t.races[0].startsAt, 13_000);
  t.night.handle(snap(3, 13_000, { inRace: true, status: 'finished' }));
  assert.equal(t.raceSnaps.length, 1);
  t.night.handle(snap(4, 40_000, { inRace: true, status: 'racing' }));
  assert.equal(t.nextRaces.length, 1);
  assert.deepEqual(t.nextRaces[0], []);
  assert.equal(t.raceSnaps.length, 1);
  t.night.handle(snap(5, 40_000, { inRace: true, status: 'racing' }));
  t.night.handle(snap(6, 13_000, { inRace: true, status: 'finished' }));
  assert.equal(t.nextRaces.length, 1);
  assert.equal(t.raceSnaps.length, 1);
  assert.equal(t.countdowns.length, 1);
  assert.equal(t.resumes.length, 0);
});

test('while racing, a snapshot with the same startsAt (or none) still goes to the race', () => {
  const { t } = racing();
  t.night.handle(snap(3, 13_000, { inRace: true, status: 'racing' }));
  t.night.handle(snap(4, null, { inRace: true, status: 'racing' }));
  assert.equal(t.raceSnaps.length, 2);
  assert.equal(t.nextRaces.length, 0);
});

test('statuses while racing go to the race', () => {
  const { t } = racing();
  t.night.status('lost');
  t.night.status('ok');
  assert.deepEqual(t.raceStatuses, ['lost', 'ok']);
  assert.equal(t.named('showRoomMessage').length, 0);
  t.night.status('unknown');
  assert.deepEqual(t.raceStatuses, ['lost', 'ok', 'unknown']);
  assert.equal(t.named('onUnknown').length, 0);
});

test('a page already waiting gets a late Start: the race, not a resume', () => {
  const t = setup({ at: 20_000, resume: true });
  t.night.handle(snap(1, null));
  t.night.handle(snap(2, 18_000, { inRace: true, status: 'racing' }));
  assert.equal(t.resumes.length, 0);
  assert.equal(t.races.length, 1);
  assert.equal(t.races[0].startedAt, 18_000);
  assert.equal(t.races[0].startsAt, 18_000);
  assert.equal(t.night.racing(), true);
});

// "Back to race setup" → Leave mid-race: the reloaded page must not step
// back into the race it just left.
function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    map: m,
  };
}

test('a declined race is declined for its startsAt only', () => {
  const s = fakeStorage();
  assert.equal(declinedRace(s, 5000), false);
  declineRace(s, 5000);
  assert.equal(s.map.get('wm-room-declined'), '5000');
  assert.equal(declinedRace(s, 5000), true);
  assert.equal(declinedRace(s, 9000), false); // a newer race
  assert.equal(declinedRace(s, null), false);
});

test('clearing the declined race lets it be joined again', () => {
  const s = fakeStorage();
  declineRace(s, 5000);
  clearDeclined(s);
  assert.equal(declinedRace(s, 5000), false);
  assert.equal(s.map.has('wm-room-declined'), false);
});

test('the declined helpers survive a storage that throws', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  declineRace(bad, 1);
  clearDeclined(bad);
  assert.equal(declinedRace(bad, 1), false);
});

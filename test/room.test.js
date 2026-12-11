import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoom } from '../tools/race-server/room.js';

const RACE = { start: 'Cat', goal: 'Dog', trips: 1, routes: 1, level: 'easy', w: '' };

test('join gives a token and id; snapshot hides tokens', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  assert.match(a.token, /^[0-9a-f]{32}$/);
  const snap = room.snapshot(0);
  assert.equal(snap.players[0].name, 'Sam');
  assert.ok(!JSON.stringify(snap).includes(a.token));
});
test('ninth player is refused; the host keeps a seat', () => {
  const room = createRoom();
  for (let i = 0; i < 7; i++) room.join(`P${i}`, 0);
  assert.deepEqual(room.join('Eight', 0), { error: 'full' });
  assert.equal(room.snapshot(0).players.length, 7);
  const h = room.hostJoin('Ed', 0);
  assert.match(h.token, /^[0-9a-f]{32}$/);
  assert.equal(room.snapshot(0).players.length, 8);
  assert.deepEqual(room.join('Nine', 0), { error: 'full' });
});
test('publish during a race leaves progress and startsAt alone', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.enter(a.token, 'Bird', 2, 4000);
  room.publish({ ...RACE, goal: 'Fish' });
  const snap = room.snapshot(4000);
  assert.equal(snap.startsAt, 3000);
  assert.equal(snap.players[0].status, 'racing');
  assert.equal(snap.players[0].article, 'Bird');
  assert.equal(snap.race.goal, 'Fish');
});
test('a removed player is refused everywhere', () => {
  const room = createRoom();
  room.hostJoin('Ed', 0);
  const s = room.join('Stranger', 0);
  assert.equal(room.remove(s.id), true);
  assert.deepEqual(room.enter(s.token, 'Japan', 1, 0), { error: 'removed' });
  assert.equal(room.snapshot(0).players.some((p) => p.name === 'Stranger'), false);
});
test('the host cannot be removed', () => {
  const room = createRoom();
  const h = room.hostJoin('Ed', 0);
  assert.equal(room.remove(h.id), false);
});
test('start needs a race; finish time runs from the countdown end', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  assert.deepEqual(room.start(0), { error: 'no race' });
  room.publish(RACE);
  assert.deepEqual(room.start(1000), { startsAt: 4000 });
  room.enter(a.token, 'Dog', 1, 9000);
  room.finish(a.token, 1, 9000);
  const p = room.snapshot(9000).players[0];
  assert.equal(p.status, 'finished');
  assert.equal(p.time, 5000);
});
test('a late joiner waits; next Start brings them in and resets everyone', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.enter(a.token, 'Bird', 2, 4000);
  const b = room.join('Late', 5000);
  let snap = room.snapshot(5000);
  assert.equal(snap.players[0].inRace, true);
  assert.equal(snap.players[0].article, 'Bird');
  assert.equal(snap.players[1].inRace, false);
  assert.equal(snap.players[1].status, 'waiting');
  assert.ok(b.id !== a.id);
  room.start(6000);
  snap = room.snapshot(6000);
  for (const p of snap.players) {
    assert.equal(p.inRace, true);
    assert.equal(p.trips, 0);
    assert.equal(p.article, null);
    assert.equal(p.status, 'racing');
  }
});
test('left after a minute unseen, back when seen', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  assert.equal(room.snapshot(60000).players[0].status, 'racing');
  assert.equal(room.snapshot(60001).players[0].status, 'left');
  room.seen(a.token, 60001);
  assert.equal(room.snapshot(60001).players[0].status, 'racing');
});
test('version rises on every change and onChange fires', () => {
  const room = createRoom();
  let calls = 0;
  room.onChange(() => calls++);
  assert.equal(room.version, 0);
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.enter(a.token, 'Japan', 1, 0);
  assert.equal(room.version, 3);
  assert.equal(calls, 3);
  assert.equal(room.snapshot(0).version, 3);
});
test('bad token → unknown', () => assert.deepEqual(createRoom().enter('nope', 'Japan', 1, 0), { error: 'unknown' }));

test('host is a player, rejoin renames, invite stays out of the snapshot', () => {
  const room = createRoom();
  const h = room.hostJoin('Ed', 0);
  assert.deepEqual(room.hostJoin('Edward', 1), h);
  const snap = room.snapshot(1);
  assert.equal(snap.players.length, 1);
  assert.equal(snap.players[0].host, true);
  assert.equal(snap.players[0].name, 'Edward');
  assert.equal(room.invite, null);
  room.invite = 'secret-invite';
  assert.ok(!JSON.stringify(room.snapshot(1)).includes('secret-invite'));
});
test('giveUp records time and trips; later finish is ignored', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.giveUp(a.token, 7000, 4, 8000);
  room.finish(a.token, 5, 9000);
  const p = room.snapshot(9000).players[0];
  assert.equal(p.status, 'gave up');
  assert.equal(p.time, 5000); // 8000 now - 3000 startsAt
  assert.equal(p.trips, 4);
});
test('a give-up records where and when', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  assert.deepEqual(room.start(1000), { startsAt: 4000 });
  room.giveUp(a.token, 'Octopus', 3, 9000);
  const p = room.snapshot(9000).players[0];
  assert.equal(p.status, 'gave up');
  assert.equal(p.article, 'Octopus');
  assert.equal(p.trips, 3);
  assert.equal(p.time, 5000);
});
test('finish before the countdown ends is ignored', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.finish(a.token, 1, 2000);
  assert.equal(room.snapshot(2000).players[0].status, 'racing');
});
test('leave removes the player; token is then unknown', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.leave(a.token);
  assert.equal(room.snapshot(0).players.length, 0);
  assert.deepEqual(room.seen(a.token, 1), { error: 'unknown' });
});

test('tick announces a player becoming left, and coming back', () => {
  const room = createRoom({ leftAfterMs: 60000 });
  const host = room.hostJoin('Ed', 0);
  const sam = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.seen(host.token, 61000);
  const v = room.version;
  room.tick(61000);
  assert.equal(room.version, v + 1);
  assert.equal(room.snapshot(61000).players.find((p) => p.name === 'Sam').status, 'left');
  room.tick(62000);
  assert.equal(room.version, v + 1);
  room.seen(sam.token, 63000);
  room.tick(63000);
  assert.equal(room.version, v + 2);
  assert.equal(room.snapshot(63000).players.find((p) => p.name === 'Sam').status, 'racing');
});
test('tick ignores players who finished or are waiting', () => {
  const room = createRoom({ leftAfterMs: 60000 });
  const host = room.hostJoin('Ed', 0);
  const sam = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.join('Waiting', 0); // joined after the start: not in the race
  room.finish(sam.token, 1, 5000);
  room.seen(host.token, 120000);
  const v = room.version;
  room.tick(120000);
  assert.equal(room.version, v);
});

test('bonus: counted after finishing or giving up, only upward', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  const b = room.join('Ana', 0);
  room.publish(RACE);
  room.start(0);
  assert.equal(room.snapshot(4000).players[0].bonus, 0);
  room.bonus(a.token, 2, 4000); // still racing: ignored
  assert.equal(room.snapshot(4000).players[0].bonus, 0);
  room.finish(a.token, 1, 5000);
  room.giveUp(b.token, 'Cat', 0, 5000);
  assert.deepEqual(room.bonus(a.token, 2, 6000), {});
  room.bonus(b.token, 1, 6000);
  room.bonus(a.token, 1, 7000); // lower: ignored
  const snap = room.snapshot(7000);
  assert.equal(snap.players[0].bonus, 2);
  assert.equal(snap.players[1].bonus, 1);
});
test('bonus: a new race resets it, and a late bonus from the old race is ignored', () => {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  room.finish(a.token, 1, 5000);
  room.bonus(a.token, 3, 6000);
  room.start(10000);
  room.bonus(a.token, 4, 10500); // racing again: ignored
  assert.equal(room.snapshot(10500).players[0].bonus, 0);
});
test('bonus: unknown and removed tokens get errors; waiting players are ignored', () => {
  const room = createRoom();
  assert.deepEqual(room.bonus('f'.repeat(32), 1, 0), { error: 'unknown' });
  const a = room.join('Sam', 0);
  const v = room.version;
  room.bonus(a.token, 1, 0);
  assert.equal(room.version, v);
});

// --- routes ---------------------------------------------------------------
function racingRoom() {
  const room = createRoom();
  const a = room.join('Sam', 0);
  room.publish(RACE);
  room.start(0);
  return { room, a };
}
const me = (room, now = 10000) => room.snapshot(now).players[0];

test('routes: recorded from enters, shown only once done', () => {
  const { room, a } = racingRoom();
  ['Octopus', 'Mollusca', 'Snail', 'Mollusca', 'Cephalopod'].forEach((t, i) => room.enter(a.token, t, i, 4000 + i));
  assert.equal(me(room).route, null);
  assert.equal(me(room).routeMore, 0);
  room.finish(a.token, 4, 10000);
  assert.deepEqual(me(room).route, ['Octopus', 'Mollusca', 'Snail', 'Mollusca', 'Cephalopod']);
  assert.equal(me(room).routeMore, 0);
});

test('routes: a repeated title in a row is added once', () => {
  const { room, a } = racingRoom();
  room.enter(a.token, 'Octopus', 0, 4000);
  room.enter(a.token, 'Octopus', 0, 4001);
  room.enter(a.token, 'Squid', 1, 4002);
  room.finish(a.token, 1, 10000);
  assert.deepEqual(me(room).route, ['Octopus', 'Squid']);
});

test('routes: frozen after finishing or giving up', () => {
  const { room, a } = racingRoom();
  room.enter(a.token, 'Octopus', 0, 4000);
  room.enter(a.token, 'Squid', 1, 4001);
  room.giveUp(a.token, 'Squid', 1, 5000);
  room.enter(a.token, 'Ink', 2, 6000);
  assert.deepEqual(me(room).route, ['Octopus', 'Squid']);
});

test('routes: a new race clears them', () => {
  const { room, a } = racingRoom();
  room.enter(a.token, 'Octopus', 0, 4000);
  room.finish(a.token, 0, 10000);
  room.start(20000);
  assert.equal(me(room, 20000).route, null);
  room.enter(a.token, 'Tea', 0, 24000);
  room.finish(a.token, 0, 30000);
  assert.deepEqual(me(room, 30000).route, ['Tea']);
});

test('routes: capped at 300, the rest counted', () => {
  const { room, a } = racingRoom();
  for (let i = 0; i < 350; i++) room.enter(a.token, `T${i}`, i, 4000 + i);
  room.finish(a.token, 349, 10000);
  const p = me(room);
  assert.equal(p.route.length, 300);
  assert.equal(p.route[299], 'T299');
  assert.equal(p.routeMore, 50);
});

test('routes: capped by total length too, so long titles cannot bloat the room', () => {
  const { room, a } = racingRoom();
  for (let i = 0; i < 100; i++) room.enter(a.token, `${i}`.padEnd(255, 'x'), i, 4000 + i);
  room.finish(a.token, 99, 10000);
  const p = me(room);
  assert.ok(p.route.join('').length <= 3000);
  assert.equal(p.route.length + p.routeMore, 100);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, checkMessage, readJson } from '../tools/race-server/messages.js';

const T = 'ab'.repeat(16); // a valid token: 32 lowercase hex characters

test('cleanName', () => {
  assert.equal(cleanName('  Sam '), 'Sam');
  assert.equal(cleanName('a\u0000b\nc'), 'abc');
  assert.equal(cleanName('x'.repeat(30)).length, 20);
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName(42), null);
  assert.equal(cleanName('<img src=x onerror=alert(1)>'), '<img src=x onerror=a'); // kept as text, cut to 20
});
test('checkMessage keeps known fields only', () => {
  assert.deepEqual(checkMessage('enter', { token: T, title: 'Japan', trips: 2, extra: 1 }), { ok: true, value: { token: T, title: 'Japan', trips: 2 } });
});
test('checkMessage rejects bad values', () => {
  for (const [type, body] of [
    ['enter', { token: T, title: 'x'.repeat(256), trips: 1 }],
    ['enter', { token: T, title: 'Japan', trips: 1.5 }],
    ['enter', { token: T, title: 'Japan', trips: 10001 }],
    ['enter', { title: 'Japan', trips: 1 }],
    ['enter', { token: 'ab', title: 'Japan', trips: 1 }],
    ['enter', { token: 'AB'.repeat(16), title: 'Japan', trips: 1 }],
    ['join', { name: '' }],
    ['explode', {}],
    ['enter', null],
    ['enter', [1]],
    ['remove', { id: -1 }],
    ['remove', { id: 1.5 }],
    ['giveup', { token: T, at: '', trips: 1 }],
    ['publish', { race: { start: 'A', goal: 'B', trips: 2, routes: 3, level: 'nope', w: '' } }],
    ['publish', { race: { start: 'A', goal: 'B', trips: 2, routes: 3, level: null, w: 'x'.repeat(2001) } }],
  ]) assert.equal(checkMessage(type, body).ok, false, type + JSON.stringify(body).slice(0, 60));
});
test('checkMessage accepts the other types', () => {
  assert.deepEqual(checkMessage('join', { name: ' Sam ', x: 1 }), { ok: true, value: { name: 'Sam' } });
  assert.deepEqual(checkMessage('host-join', { name: 'Host' }), { ok: true, value: { name: 'Host' } });
  assert.deepEqual(checkMessage('finish', { token: T, trips: 3 }), { ok: true, value: { token: T, trips: 3 } });
  assert.deepEqual(checkMessage('giveup', { token: T, at: 'Peru', trips: 1, z: 1 }), { ok: true, value: { token: T, at: 'Peru', trips: 1 } });
  assert.deepEqual(checkMessage('leave', { token: T }), { ok: true, value: { token: T } });
  assert.deepEqual(checkMessage('start', { junk: 1 }), { ok: true, value: {} });
  assert.deepEqual(checkMessage('remove', { id: 0 }), { ok: true, value: { id: 0 } });
  const race = { start: 'A', goal: 'B', trips: 2, routes: 3, level: 'hard', w: 'abc' };
  assert.deepEqual(checkMessage('publish', { race: { ...race, extra: 1 } }), { ok: true, value: { race } });
  assert.equal(checkMessage('publish', { race: { ...race, level: null } }).ok, true);
});
test('checkMessage ignores inherited type names', () => {
  assert.equal(checkMessage('constructor', {}).ok, false);
  assert.equal(checkMessage('__proto__', {}).ok, false);
});
test('readJson refuses big and broken bodies', async () => {
  const { Readable } = await import('node:stream');
  const req = (text) => Readable.from([Buffer.from(text)]);
  assert.deepEqual(await readJson(req('{"a":1}')), { a: 1 });
  await assert.rejects(readJson(req('x'.repeat(3000))), (e) => e.status === 413);
  await assert.rejects(readJson(req('not json')), (e) => e.status === 400);
  await assert.rejects(readJson(req('[1]')), (e) => e.status === 400);
  await assert.rejects(readJson(req('null')), (e) => e.status === 400);
});

test('names lose bidi overrides and zero-width characters; real titles still pass', () => {
  assert.equal(cleanName('Sam\u202Eevil'), 'Samevil');
  assert.equal(cleanName('Sa\u200Bm'), 'Sam');
  assert.equal(cleanName('\u200B\u202E'), null);
  for (const title of ['Café', '日本', 'Москва', 'القاهرة']) {
    assert.equal(checkMessage('enter', { token: T, title, trips: 1 }).ok, true, title);
  }
  for (const title of ['Ja\u202Epan', 'Ja\u200Bpan']) {
    assert.equal(checkMessage('enter', { token: T, title, trips: 1 }).ok, false, title);
  }
});

test('bonus: a whole count from 0 to 1000 with a token', () => {
  assert.deepEqual(checkMessage('bonus', { token: T, count: 3 }), { ok: true, value: { token: T, count: 3 } });
  assert.equal(checkMessage('bonus', { token: T, count: 0 }).ok, true);
  assert.equal(checkMessage('bonus', { token: T, count: 1000 }).ok, true);
  for (const count of [-1, 1001, 1.5, '3', null, undefined]) assert.equal(checkMessage('bonus', { token: T, count }).ok, false);
  assert.equal(checkMessage('bonus', { token: 'nope', count: 1 }).ok, false);
  assert.deepEqual(checkMessage('bonus', { token: T, count: 1, extra: 'x' }), { ok: true, value: { token: T, count: 1 } });
});

test('a title with a lone surrogate is refused', () => {
  const T = 'ab'.repeat(16);
  assert.equal(checkMessage('enter', { token: T, title: 'Ja\uD800pan', trips: 1 }).ok, false);
  assert.equal(checkMessage('enter', { token: T, title: 'Emoji 😀', trips: 1 }).ok, true);
});

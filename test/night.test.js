import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { findInvite, findCloudflared, openWhenListening } from '../tools/race-server/night.js';

test('findInvite', () => {
  assert.equal(findInvite('INF |  https://sweet-cat-alpha.trycloudflare.com  |'), 'https://sweet-cat-alpha.trycloudflare.com');
  assert.equal(findInvite('https://evil.com https://x.trycloudflare.com.evil.com'), null);
  assert.equal(findInvite('nothing here'), null);
});

test('findCloudflared: PATH first, then the usual folders, else null', () => {
  const seen = (...have) => (p) => have.includes(p);
  assert.equal(findCloudflared({ exists: () => false, path: '' }), null);
  assert.equal(findCloudflared({ exists: seen('C:/Program Files/cloudflared/cloudflared.exe'), path: '' }), 'C:/Program Files/cloudflared/cloudflared.exe');
  assert.equal(
    findCloudflared({ exists: seen('C:/Program Files (x86)/cloudflared/cloudflared.exe', 'C:/Program Files/cloudflared/cloudflared.exe'), path: '' }),
    'C:/Program Files (x86)/cloudflared/cloudflared.exe');
});

test('findInvite ignores cloudflared\'s own api host', () => {
  assert.equal(findInvite('Post "https://api.trycloudflare.com/tunnel": dial tcp 1.2.3.4:443: i/o timeout'), null);
  assert.equal(findInvite('Post "https://api.trycloudflare.com/tunnel" |  https://sweet-cat-alpha.trycloudflare.com  |'), 'https://sweet-cat-alpha.trycloudflare.com');
});

test('openWhenListening: tunnel only after both doors listen; a listen error never starts it', () => {
  const door = () => new EventEmitter();
  let started = 0; const failed = [];
  const a = door(), b = door();
  openWhenListening([{ server: a, port: 1 }, { server: b, port: 2 }], () => started++, (m) => failed.push(m));
  a.emit('listening');
  assert.equal(started, 0);
  b.emit('listening');
  assert.equal(started, 1);

  started = 0; failed.length = 0;
  const c = door(), d = door();
  openWhenListening([{ server: c, port: 8787 }, { server: d, port: 8788 }], () => started++, (m) => failed.push(m));
  c.emit('listening');
  d.emit('error', Object.assign(new Error('x'), { code: 'EADDRINUSE' }));
  assert.equal(started, 0);
  assert.match(failed[0], /Port 8788 is already in use/);
});

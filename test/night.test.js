import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findInvite, findCloudflared } from '../tools/race-server/night.js';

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

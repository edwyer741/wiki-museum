import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { findInvite, findCloudflared, openWhenListening, wantsTunnel, startLeftTicker } from '../tools/race-server/night.js';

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

test('cloudflaredConfigFound: refuses when a config file would change the quick tunnel', async () => {
  const { cloudflaredConfigFound, tunnelArgs } = await import('../tools/race-server/night.js');
  assert.equal(cloudflaredConfigFound({ exists: () => false, home: 'C:/Users/x' }), null);
  assert.equal(cloudflaredConfigFound({ exists: (p) => p === 'C:/Users/x/.cloudflared/config.yml', home: 'C:/Users/x' }), 'C:/Users/x/.cloudflared/config.yml');
  assert.equal(cloudflaredConfigFound({ exists: (p) => p.endsWith('config.yaml'), home: 'C:/Users/x' }), 'C:/Users/x/.cloudflared/config.yaml');
  assert.equal(cloudflaredConfigFound({ exists: () => true, home: '' }), null); // no home: nothing to check
  assert.ok(tunnelArgs(8788, '127.0.0.1').includes('--no-autoupdate'));
  assert.deepEqual(tunnelArgs(8788, '127.0.0.1').slice(0, 3), ['tunnel', '--no-autoupdate', '--url']);
});

test('tunnelEnv keeps only the basics', async () => {
  const { tunnelEnv } = await import('../tools/race-server/night.js');
  const env = tunnelEnv({ PATH: 'p', SystemRoot: 'C:/Windows', USERPROFILE: 'u', TEMP: 't', TMP: 't', HOMEDRIVE: 'C:', HOMEPATH: 'hp',
    LOCALAPPDATA: 'l', APPDATA: 'a', TUNNEL_TOKEN: 'x', TUNNEL_URL: 'http://evil', TUNNEL_ORIGIN_CERT: 'c', SECRET: 's' });
  assert.deepEqual(Object.keys(env).sort(), ['APPDATA', 'HOMEDRIVE', 'HOMEPATH', 'LOCALAPPDATA', 'PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE']);
  assert.deepEqual(tunnelEnv({ PATH: 'p' }), { PATH: 'p' });
});

test('the invite is cleared when cloudflared exits or errors', async () => {
  const { clearInviteOnStop } = await import('../tools/race-server/night.js');
  for (const event of ['exit', 'error']) {
    const child = new EventEmitter();
    const room = { invite: 'https://x.trycloudflare.com' };
    clearInviteOnStop(child, room);
    assert.equal(room.invite, 'https://x.trycloudflare.com');
    child.emit(event, event === 'error' ? new Error('x') : 1);
    assert.equal(room.invite, null, event);
  }
});

test('--local skips the tunnel; anything else opens it', () => {
  assert.equal(wantsTunnel(['node', 'night.js']), true);
  assert.equal(wantsTunnel(['node', 'night.js', '--local']), false);
  assert.equal(wantsTunnel(['node', 'night.js', '--locale']), true);
});

test('cloudflared settings in any of its folders stop a race night', async () => {
  const { cloudflaredConfigFound } = await import('../tools/race-server/night.js');
  const home = 'C:/Users/x';
  assert.equal(cloudflaredConfigFound({ exists: (p) => p === `${home}/.cloudflare-warp/config.yaml`, home }), `${home}/.cloudflare-warp/config.yaml`);
  assert.equal(cloudflaredConfigFound({ exists: (p) => p === `${home}/cloudflare-warp/config.yml`, home }), `${home}/cloudflare-warp/config.yml`);
  assert.equal(cloudflaredConfigFound({ exists: (p) => p === `${home}/.cloudflared/config.yaml`, home }), `${home}/.cloudflared/config.yaml`);
});

test('the left ticker ticks and stops', () => {
  const calls = [];
  const ticks = [];
  const cleared = [];
  const handle = { unrefd: false, unref() { this.unrefd = true; } };
  const room = { tick: (t) => ticks.push(t) };
  const stop = startLeftTicker(room, {
    now: () => 1234,
    setInterval: (fn, ms) => { calls.push({ fn, ms }); return handle; },
    clearInterval: (h) => cleared.push(h),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].ms, 5000);
  assert.equal(handle.unrefd, true);
  calls[0].fn();
  assert.deepEqual(ticks, [1234]);
  stop();
  assert.deepEqual(cleared, [handle]);
});

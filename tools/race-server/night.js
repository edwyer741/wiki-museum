// A race night: the race server (private door, 8787) plus the public door
// (8788) opened to friends through a Cloudflare quick tunnel.
//   npm run race-night
// Only this PC can reach either door directly; cloudflared carries friends'
// requests to the public door, which answers the room messages and serves the
// game, nothing else.
import { existsSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const PRIVATE_PORT = 8787;
const PUBLIC_PORT = 8788;
const HOST = '127.0.0.1';
const FALLBACKS = [
  'C:/Program Files (x86)/cloudflared/cloudflared.exe',
  'C:/Program Files/cloudflared/cloudflared.exe',
];

// The first https://<name>.trycloudflare.com in some text. The name must end
// the host, and api.trycloudflare.com (cloudflared's own server, named in its
// error lines) is not an invite: "x.trycloudflare.com.evil.com" is somebody else's address.
export function findInvite(text) {
  const m = /https:\/\/(?!api\.trycloudflare\.com)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.trycloudflare\.com(?![a-z0-9.-])/.exec(String(text));
  return m ? m[0] : null;
}

// cloudflared.exe on the PATH, then the usual install folders; null if absent.
export function findCloudflared({ exists = existsSync, path = process.env.PATH ?? '' } = {}) {
  for (const dir of path.split(delimiter).filter(Boolean)) {
    const file = join(dir, 'cloudflared.exe');
    if (exists(file)) return file;
  }
  return FALLBACKS.find((f) => exists(f)) ?? null;
}

// An ingress config in any of cloudflared's settings folders (~/.cloudflared,
// ~/.cloudflare-warp, ~/cloudflare-warp) could change what the quick tunnel points
// at. Returns the first such file found (so it can be named), or null.
export function cloudflaredConfigFound({ exists = existsSync, home = process.env.USERPROFILE ?? homedir() } = {}) {
  if (!home) return null;
  const folders = ['.cloudflared', '.cloudflare-warp', 'cloudflare-warp'];
  return folders.flatMap((d) => ['config.yml', 'config.yaml'].map((f) => `${home}/${d}/${f}`)).find((f) => exists(f)) ?? null;
}

// Only these variables reach cloudflared, so stray TUNNEL_* settings can't change what it does.
const KEEP_ENV = ['PATH', 'SystemRoot', 'USERPROFILE', 'TEMP', 'TMP', 'HOMEDRIVE', 'HOMEPATH', 'LOCALAPPDATA', 'APPDATA'];
export function tunnelEnv(env = process.env) {
  return Object.fromEntries(KEEP_ENV.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]));
}

export const tunnelArgs = (port, host) => ['tunnel', '--no-autoupdate', '--url', `http://${host}:${port}`];

// A dead tunnel must not leave its link on the host's page.
export function clearInviteOnStop(child, room) {
  const clear = () => { room.invite = null; };
  child.on('exit', clear);
  child.on('error', clear);
}

// Opens the tunnel only once both doors really listen: if a port is taken,
// say so and never start cloudflared (it would publish whatever owns the port).
export function openWhenListening(servers, startTunnel, fail) {
  let waiting = servers.length;
  for (const { server, port } of servers) {
    server.once('error', (err) => fail(err.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Is another race night (or race server) running?`
      : `Couldn't open port ${port}: ${err.message}`));
    server.once('listening', () => { if (--waiting === 0) startTunnel(); });
  }
}

// --local: only this PC's own door, no tunnel to the internet (for testing).
export const wantsTunnel = (argv) => !argv.includes('--local');

export function startLeftTicker(room, {
  every = 5000, now = Date.now, setInterval = globalThis.setInterval, clearInterval = globalThis.clearInterval,
} = {}) {
  const handle = setInterval(() => room.tick(now()), every);
  if (typeof handle?.unref === 'function') handle.unref();
  return () => clearInterval(handle);
}

async function main() {
  const tunnel = wantsTunnel(process.argv);
  const config = tunnel ? cloudflaredConfigFound() : null;
  if (config) {
    console.error([`Found ${config}.`,
      'A cloudflared config file could change where the link leads, so no race night is started.',
      'Rename or move that file, then run npm run race-night again.'].join('\n'));
    process.exit(1);
  }
  const cloudflared = tunnel ? findCloudflared() : null;
  if (tunnel && !cloudflared) {
    console.error('cloudflared is not installed. It opens the link your friends use.\n'
      + 'Install it (once) in PowerShell:\n  winget install --id Cloudflare.cloudflared\n'
      + 'then open a new PowerShell window and run npm run race-night again.');
    process.exit(1);
  }
  const { loadGraph } = await import('../linkmap/graph.js');
  const { MAP_DIR } = await import('../linkmap/paths.js');
  const { createRoom } = await import('./room.js');
  const { createServer } = await import('./server.js');
  const { createPublicServer } = await import('./public-door.js');

  console.log('Loading link map…');
  const t = Date.now();
  const graph = await loadGraph(MAP_DIR).catch((err) => {
    console.error(`Couldn't load the link map from ${MAP_DIR}.\nBuild it first: npm run linkmap:build\n(${err.message})`);
    process.exit(1);
  });
  console.log(`Loaded ${graph.n.toLocaleString()} articles in ${Math.round((Date.now() - t) / 1000)} s.`);

  const room = createRoom();
  startLeftTicker(room);
  const privateDoor = createServer(graph, { room });
  const publicDoor = createPublicServer(room);
  openWhenListening([
    { server: privateDoor, port: PRIVATE_PORT },
    { server: publicDoor, port: PUBLIC_PORT },
  ], () => {
    console.log(`Race server ready: http://localhost:${PRIVATE_PORT}`);
    if (tunnel) { openTunnel(room, publicDoor); return; }
    room.invite = `http://${HOST}:${PUBLIC_PORT}`;
    console.log(`Friends' door on this PC only (no tunnel): http://127.0.0.1:${PUBLIC_PORT}`);
    console.log('Press Ctrl+C to stop.');
  }, (msg) => { console.error(msg); process.exit(1); });
  privateDoor.listen(PRIVATE_PORT, HOST);
  publicDoor.listen(PUBLIC_PORT, HOST);

  function openTunnel(room, publicDoor) {
  // No shell: the path and arguments go straight to cloudflared.
  const child = spawn(cloudflared, tunnelArgs(PUBLIC_PORT, HOST), {
    shell: false, env: tunnelEnv(), stdio: ['ignore', 'pipe', 'pipe'],
  });
  clearInviteOnStop(child, room);
  const scan = (line) => {
    if (room.invite) return;
    const invite = findInvite(line);
    if (!invite) return;
    room.invite = invite;
    console.log(`Invite link: ${invite}`);
    console.log('Leave this window open during the race night. Press Ctrl+C to stop.');
  };
  for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', scan);
  child.on('error', (err) => {
    console.error(`Couldn't start cloudflared: ${err.message}`);
    publicDoor.close();
  });
  child.on('exit', (code) => {
    publicDoor.close();
    console.error(`cloudflared stopped (code ${code}). Friends can no longer connect. `
      + 'Stop (Ctrl+C) and run npm run race-night again to open a new link.');
  });
  const stop = () => { child.kill(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('exit', () => child.kill());
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();

// A race night: the race server (private door, 8787) plus the public door
// (8788) opened to friends through a Cloudflare quick tunnel.
//   npm run race-night
// Only this PC can reach either door directly; cloudflared carries friends'
// requests to the public door, which answers the room messages and serves the
// game, nothing else.
import { existsSync } from 'node:fs';
import { join, delimiter } from 'node:path';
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
// the host: "x.trycloudflare.com.evil.com" is somebody else's address.
export function findInvite(text) {
  const m = /https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.trycloudflare\.com(?![a-z0-9.-])/.exec(String(text));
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

async function main() {
  const cloudflared = findCloudflared();
  if (!cloudflared) {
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
  const privateDoor = createServer(graph, { room }).listen(PRIVATE_PORT, HOST);
  const publicDoor = createPublicServer(room).listen(PUBLIC_PORT, HOST);
  privateDoor.once('listening', () => console.log(`Race server ready: http://localhost:${PRIVATE_PORT}`));

  // No shell: the path and arguments go straight to cloudflared.
  const child = spawn(cloudflared, ['tunnel', '--url', `http://${HOST}:${PUBLIC_PORT}`], {
    shell: false, stdio: ['ignore', 'pipe', 'pipe'],
  });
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();

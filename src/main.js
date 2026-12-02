// Entry point: loads an article, builds its museum, and runs the game loop.
//
// Pick the article with the address bar, for example:
//   http://localhost:5173/?article=Tea

import * as THREE from 'three';
import { ps1Uniforms } from './ps1.js';
import { fetchArticle } from './wiki.js';
import { buildMuseum } from './museum.js';
import { PlayerControls } from './controls.js';
import { Reader } from './reader.js';

const DEFAULT_ARTICLE = 'Octopus';

// The game draws at this many pixels tall, then CSS stretches it to fit the
// window. 240 is the classic PS1 height.
const INTERNAL_HEIGHT = 240;

// Fog color = background color, so distant things fade into darkness.
const FOG_COLOR = 0x140e18;

const canvas = document.getElementById('game');
const startScreen = document.getElementById('start-screen');
const statusText = document.getElementById('status');
const enterText = document.getElementById('enter');
const form = document.getElementById('article-form');
const input = document.getElementById('article-input');
const sourceLink = document.getElementById('source-link');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.Fog(FOG_COLOR, 3, 17);

const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.1, 60);
scene.add(camera);

// The player carries a warm lantern, so nearby walls are always lit.
// (decay 0 = even glow that fades out by 14 m, so walls never blow out to
// white when you stand right next to them.)
const lantern = new THREE.PointLight(0xffd8a0, 1.4, 14, 0);
camera.add(lantern);

const player = new PlayerControls(camera, canvas);
const reader = new Reader(camera, player);
let museum = null;

// While developing, expose things to the browser console for testing.
if (import.meta.env.DEV) {
  window.player = player;
  window.getMuseum = () => museum;
  window.debug = { renderer, scene, camera, reader };
  // Runs n frames immediately (for tests where the page isn't on screen).
  window.debug.step = (n = 1, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      player.update(dt);
      museum?.update(camera.position);
      reader.update();
    }
    renderer.render(scene, camera);
  };
}

// --- Start screen ---------------------------------------------------------

startScreen.addEventListener('click', () => {
  if (museum) player.lock();
});
player.onLockChange = (locked) => {
  startScreen.classList.toggle('hidden', locked);
};

// Typing an article and pressing Go reloads the page with that article.
form.addEventListener('click', (e) => e.stopPropagation());
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = input.value.trim();
  if (title) location.search = new URLSearchParams({ article: title }).toString();
});

async function load(title) {
  statusText.textContent = `Loading "${title}"…`;
  try {
    const article = await fetchArticle(title);
    museum = buildMuseum(scene, article);
    scene.fog.far = museum.fogFar;
    // Don't draw anything past the fog: it would be invisible anyway.
    camera.far = museum.fogFar + 1;
    camera.updateProjectionMatrix();
    player.colliders = museum.colliders;
    reader.pickables = museum.pickables;
    player.setPosition(museum.spawn.x, museum.spawn.z, museum.spawn.yaw);
    statusText.textContent = article.title;
    sourceLink.href = `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`;
    document.title = `${article.title} · Wiki Museum`;
    enterText.classList.remove('hidden');
  } catch (err) {
    statusText.textContent = `Couldn't load "${title}": ${err.message}`;
    console.error(err);
  }
}

// --- Rendering -------------------------------------------------------------

function resize() {
  const aspect = window.innerWidth / window.innerHeight;
  const width = Math.round(INTERNAL_HEIGHT * aspect);
  // "false" = only change the drawing size, not the on-screen size.
  renderer.setSize(width, INTERNAL_HEIGHT, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  // Snap vertices to the screen's pixel grid (subtle PS1 wobble).
  ps1Uniforms.uSnap.value.set(width / 2, INTERNAL_HEIGHT / 2);
}
window.addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
function frame() {
  // Cap the time step so a lag spike can't cause a huge jump.
  const dt = Math.min(clock.getDelta(), 0.1);
  player.update(dt);
  museum?.update(camera.position);
  reader.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

const params = new URLSearchParams(location.search);
load(params.get('article') || DEFAULT_ARTICLE);

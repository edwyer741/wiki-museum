// Entry point: loads an article, builds its museum, runs the game loop, and
// handles traveling through doors to other articles.
//
// Pick the starting article with the address bar, for example:
//   http://localhost:5173/?article=Tea

import * as THREE from 'three';
import { ps1Uniforms } from './ps1.js';
import { fetchArticle } from './wiki.js';
import { buildMuseum } from './museum.js';
import { PlayerControls } from './controls.js';
import { Reader } from './reader.js';
import { skyTexture, SKY_HORIZON } from './textures.js';

const DEFAULT_ARTICLE = 'Octopus';

// The game draws at this many pixels tall, then CSS stretches it to fit the
// window. 240 is the classic PS1 height.
const INTERNAL_HEIGHT = 240;

// Outside is a bright, warm sky (the scene's background, seen through
// windows and skylights). The fog is its horizon color, so distant things
// fade into a warm haze that blends into the sky.
const FOG_COLOR = new THREE.Color().setRGB(...SKY_HORIZON.map((v) => v / 255), THREE.SRGBColorSpace);

const FADE_MS = 350; // must match the #transition fade in style.css
const MIN_TRANSITION_MS = 900; // the title card stays up at least this long

const canvas = document.getElementById('game');
const startScreen = document.getElementById('start-screen');
const statusText = document.getElementById('status');
const enterText = document.getElementById('enter');
const pathText = document.getElementById('path');
const form = document.getElementById('article-form');
const input = document.getElementById('article-input');
const sourceLink = document.getElementById('source-link');
const transition = document.getElementById('transition');
const transitionKicker = transition.querySelector('.transition-kicker');
const transitionTitle = transition.querySelector('.transition-title');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const sky = skyTexture();
sky.mapping = THREE.EquirectangularReflectionMapping;
scene.background = sky;
scene.fog = new THREE.Fog(FOG_COLOR, 6, 28);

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

// The articles visited so far, in order. Each entry also remembers which
// door you left it through, so going back puts you in front of that door.
//   [{ title: 'Octopus', door: 'Squid' }, { title: 'Squid', door: null }]
const path = [];

// Articles already downloaded this session (so going back is instant).
const cache = new Map();

async function getArticle(title) {
  if (cache.has(title)) return cache.get(title);
  const article = await fetchArticle(title);
  cache.set(title, article);
  cache.set(article.title, article); // also under its real title (redirects)
  return article;
}

// --- Start screen ---------------------------------------------------------

startScreen.addEventListener('click', () => {
  if (museum) player.lock();
});
player.onLockChange = (locked) => {
  startScreen.classList.toggle('hidden', locked);
};

// Typing an article and pressing Go starts over from that article.
form.addEventListener('click', (e) => e.stopPropagation());
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = input.value.trim();
  if (title) location.search = new URLSearchParams({ article: title }).toString();
});

function showPath() {
  pathText.classList.toggle('hidden', path.length < 2);
  const list = pathText.querySelector('.path-list');
  list.replaceChildren(
    ...path.map((p) => {
      const li = document.createElement('li');
      const step = document.createElement('span');
      step.className = 'step';
      step.textContent = p.title;
      li.append(step);
      return li;
    }),
  );
}

// --- Building a museum and traveling --------------------------------------

// Replaces the current museum with one for `article`.
function enterMuseum(article, backTo, arriveAtDoor) {
  const next = buildMuseum(scene, article, { backTo });
  museum?.dispose();
  museum = next;
  museum.onDoor = (door) => travel(door);
  scene.fog.far = museum.fogFar;
  // Past the fog, only things the fog doesn't apply to (portals, the views
  // through windows) can be seen, so nothing is drawn past their range.
  camera.far = museum.viewFar;
  camera.updateProjectionMatrix();
  player.colliders = museum.colliders;
  reader.pickables = museum.pickables;

  const spot = (arriveAtDoor && museum.spotBeforeDoor(arriveAtDoor)) || museum.spawn;
  player.setPosition(spot.x, spot.z, spot.yaw);

  statusText.textContent = article.title;
  sourceLink.href = `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`;
  document.title = `${article.title} · Wiki Museum`;
  history.replaceState(null, '', `?${new URLSearchParams({ article: article.title })}`);
  showPath();
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let traveling = false;

// Walks through `door`: fades out, loads the article, fades back in.
async function travel(door) {
  if (traveling) return;
  traveling = true;
  player.frozen = true;
  reader.close();
  if (door.portal) {
    await returnToRotunda();
    return;
  }
  transitionKicker.textContent = door.back ? 'Returning to' : 'Entering';
  transitionTitle.textContent = door.title;
  transition.classList.add('show');
  const started = performance.now();

  try {
    const [article] = await Promise.all([getArticle(door.title), wait(FADE_MS)]);
    if (door.back) {
      path.pop();
      const previous = path.at(-1);
      enterMuseum(article, path.at(-2)?.title, previous.door);
    } else {
      path.at(-1).door = door.title;
      path.push({ title: article.title, door: null });
      enterMuseum(article, path.at(-2).title);
    }
    transitionTitle.textContent = article.title;
  } catch (err) {
    console.error(err);
    transitionKicker.textContent = "Couldn't open this door";
    transitionTitle.textContent = err.message;
    await wait(2000);
    // Step back out of the doorway.
    player.setPosition(player.x + door.nx * 1.2, player.z + door.nz * 1.2, player.yaw);
  }

  await wait(Math.max(0, MIN_TRANSITION_MS - (performance.now() - started)));
  transition.classList.remove('show');
  player.frozen = false;
  traveling = false;
}

// A portal: a short fade, and you're in the rotunda, in front of the wing
// you left. Same article, so nothing loads and the path doesn't change.
async function returnToRotunda() {
  transitionKicker.textContent = 'Returning to';
  transitionTitle.textContent = 'Rotunda';
  transition.classList.add('show');
  await wait(FADE_MS);
  const spot = museum.rotundaSpot();
  player.setPosition(spot.x, spot.z, spot.yaw);
  await wait(FADE_MS);
  transition.classList.remove('show');
  player.frozen = false;
  traveling = false;
}

async function start(title) {
  statusText.textContent = `Loading "${title}"…`;
  try {
    const article = await getArticle(title);
    path.push({ title: article.title, door: null });
    enterMuseum(article, null);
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

// The HUD in the top-left corner: the article, and the section you're in.
const hudArticle = document.querySelector('.hud-article');
const hudSection = document.querySelector('.hud-section');
const hud = document.getElementById('hud');
function updateHud() {
  hud.classList.toggle('hidden', !museum);
  const article = museum?.title ?? '';
  const section = museum?.section ?? 'Rotunda';
  if (hudArticle.textContent !== article) hudArticle.textContent = article;
  if (hudSection.textContent !== section) hudSection.textContent = section;
}

function step(dt) {
  player.update(dt);
  museum?.update(camera.position, traveling ? undefined : player.yaw);
  reader.update();
  updateHud();
}

const clock = new THREE.Clock();
function frame() {
  // Cap the time step so a lag spike can't cause a huge jump.
  step(Math.min(clock.getDelta(), 0.1));
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// While developing, expose things to the browser console for testing.
if (import.meta.env.DEV) {
  window.player = player;
  window.getMuseum = () => museum;
  window.debug = { renderer, scene, camera, reader, path };
  // Runs n frames immediately (for tests where the page isn't on screen).
  window.debug.step = (n = 1, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) step(dt);
    renderer.render(scene, camera);
  };
}

const params = new URLSearchParams(location.search);
start(params.get('article') || DEFAULT_ARTICLE);

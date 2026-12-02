// Entry point: sets up the 3D scene, the low-resolution renderer, the room and
// the player, then runs the game loop.

import * as THREE from 'three';
import { ps1Uniforms } from './ps1.js';
import { buildRoom } from './room.js';
import { PlayerControls } from './controls.js';

// The game draws at this many pixels tall, then CSS stretches it to fit the
// window. 240 is the classic PS1 height.
const INTERNAL_HEIGHT = 240;

// Fog color = background color, so distant things fade into darkness.
const FOG_COLOR = 0x140e18;

const canvas = document.getElementById('game');
const startScreen = document.getElementById('start-screen');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.Fog(FOG_COLOR, 3, 16);

const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.1, 40);

const room = buildRoom(scene);
const player = new PlayerControls(camera, canvas, room.colliders);
player.setPosition(room.spawn.x, room.spawn.z, room.spawn.yaw);

// While developing, expose the player to the browser console for testing.
if (import.meta.env.DEV) window.player = player;

// Click to start; Esc releases the mouse and shows the start screen again.
startScreen.addEventListener('click', () => player.lock());
player.onLockChange = (locked) => {
  startScreen.classList.toggle('hidden', locked);
};

function resize() {
  const aspect = window.innerWidth / window.innerHeight;
  const width = Math.round(INTERNAL_HEIGHT * aspect);
  // "false" = only change the drawing size, not the on-screen size.
  renderer.setSize(width, INTERNAL_HEIGHT, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  // Snap vertices to a grid half the screen resolution (2-pixel steps).
  ps1Uniforms.uSnap.value.set(width / 4, INTERNAL_HEIGHT / 4);
}
window.addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
function frame() {
  // Cap the time step so a lag spike can't teleport you through a wall.
  const dt = Math.min(clock.getDelta(), 0.1);
  player.update(dt);
  room.update(clock.elapsedTime);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// First-person controls: WASD to walk, mouse to look, Shift to sprint.
// Sprint is a toggle: tap Shift and you sprint for as long as you keep
// moving; stop, and the next sprint needs another tap.
//
// onStep is called on each footstep (for the footstep sound).
//
// The browser's "Pointer Lock" feature hides the cursor and sends raw mouse
// movement, which is how browser games do mouse-look.

import { stepsCrossed } from './sound-logic.js';

const EYE_HEIGHT = 1.6; // meters
const WALK_SPEED = 3.5; // meters per second
const SPRINT_SPEED = 7;
const PLAYER_RADIUS = 0.35; // how close you can get to walls
const MOUSE_SENSITIVITY = 0.0022;
const MAX_STEP = 0.15; // move in small steps so you can't skip through walls
const MOVED = 0.001; // meters: less than this (pushing into a wall) isn't walking

export class PlayerControls {
  constructor(camera, canvas) {
    this.camera = camera;
    this.canvas = canvas;
    this.colliders = []; // wall line segments, set by the museum
    this.x = 0;
    this.z = 0;
    this.yaw = 0; // left/right look angle
    this.pitch = 0; // up/down look angle
    this.keys = new Set();
    this.bobTime = 0;
    this.sprintOn = false; // Shift was tapped and you haven't stopped since
    this.wasMoving = false;
    this.locked = false;
    this.frozen = false; // true while traveling between articles
    this.onStep = null; // called on each footstep
    // Options (options.js): look speed against the old speed, upside-down
    // mouse, and the head bob.
    this.lookScale = 1;
    this.invertY = false;
    this.headBob = true;

    camera.rotation.order = 'YXZ'; // turn left/right first, then tilt up/down

    document.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) this.sprintOn = true;
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const speed = MOUSE_SENSITIVITY * this.lookScale;
      this.yaw -= e.movementX * speed;
      this.pitch -= e.movementY * speed * (this.invertY ? -1 : 1);
      const limit = Math.PI / 2 - 0.05; // don't let the view flip over
      this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.keys.clear();
      this.onLockChange?.(this.locked);
    });
  }

  lock() {
    this.canvas.requestPointerLock();
  }

  setPosition(x, z, yaw = 0) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.pitch = 0;
  }

  // Pushes the player out of any wall they overlap.
  // Each wall is a line segment; the player is a circle.
  resolveCollisions() {
    for (let pass = 0; pass < 3; pass++) {
      for (const s of this.colliders) {
        const dx = s.bx - s.ax;
        const dz = s.bz - s.az;
        const len2 = dx * dx + dz * dz;
        let t = len2 ? ((this.x - s.ax) * dx + (this.z - s.az) * dz) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        const cx = s.ax + dx * t; // closest point on the wall
        const cz = s.az + dz * t;
        const ox = this.x - cx;
        const oz = this.z - cz;
        const dist = Math.hypot(ox, oz);
        const min = PLAYER_RADIUS + s.r;
        if (dist < min && dist > 1e-6) {
          this.x = cx + (ox / dist) * min;
          this.z = cz + (oz / dist) * min;
        }
      }
    }
  }

  // Called every frame. dt = seconds since the last frame.
  update(dt) {
    let forward = 0;
    let strafe = 0;
    if (this.locked && !this.frozen) {
      if (this.keys.has('KeyW')) forward += 1;
      if (this.keys.has('KeyS')) forward -= 1;
      if (this.keys.has('KeyD')) strafe += 1;
      if (this.keys.has('KeyA')) strafe -= 1;
    }

    const moving = forward !== 0 || strafe !== 0;
    if (moving) {
      const sprinting = this.sprintOn;
      const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
      // Turn "forward/sideways" input into a world direction using the yaw.
      const len = Math.hypot(forward, strafe);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const dx = ((-sin * forward + cos * strafe) / len) * speed * dt;
      const dz = ((-cos * forward - sin * strafe) / len) * speed * dt;

      const [x0, z0, bob0] = [this.x, this.z, this.bobTime];
      const steps = Math.ceil(Math.hypot(dx, dz) / MAX_STEP);
      for (let i = 0; i < steps; i++) {
        this.x += dx / steps;
        this.z += dz / steps;
        this.resolveCollisions(); // slide along walls instead of sticking
      }
      this.bobTime += dt * (sprinting ? 14 : 9);
      // A footstep on each half bob, if you actually got somewhere.
      if (Math.hypot(this.x - x0, this.z - z0) > MOVED) {
        for (let i = stepsCrossed(bob0, this.bobTime); i > 0; i--) this.onStep?.();
      }
    }
    // Stopping (or pausing, or going through a door) ends the sprint.
    if (this.wasMoving && !moving) this.sprintOn = false;
    this.wasMoving = moving;

    // A small up-and-down head bob while walking (unless it's turned off:
    // the footsteps keep its timing either way).
    const bob = moving && this.headBob ? Math.sin(this.bobTime) * 0.05 : 0;
    this.camera.position.set(this.x, EYE_HEIGHT + bob, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

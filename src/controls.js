// First-person controls: WASD to walk, mouse to look, Shift to sprint.
//
// The browser's "Pointer Lock" feature hides the cursor and sends raw mouse
// movement, which is how browser games do mouse-look.

const EYE_HEIGHT = 1.6; // meters
const WALK_SPEED = 3.5; // meters per second
const SPRINT_SPEED = 6.5;
const PLAYER_RADIUS = 0.35; // how close you can get to walls
const MOUSE_SENSITIVITY = 0.0022;

export class PlayerControls {
  constructor(camera, canvas, colliders) {
    this.camera = camera;
    this.canvas = canvas;
    this.colliders = colliders;
    this.x = 0;
    this.z = 0;
    this.yaw = 0; // left/right look angle
    this.pitch = 0; // up/down look angle
    this.keys = new Set();
    this.bobTime = 0;
    this.locked = false;

    camera.rotation.order = 'YXZ'; // turn left/right first, then tilt up/down

    document.addEventListener('keydown', (e) => this.keys.add(e.code));
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.yaw -= e.movementX * MOUSE_SENSITIVITY;
      this.pitch -= e.movementY * MOUSE_SENSITIVITY;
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

  // Is a circle at (x, z) overlapping any wall or object?
  blocked(x, z) {
    return this.colliders.some(
      (c) =>
        x > c.minX - PLAYER_RADIUS &&
        x < c.maxX + PLAYER_RADIUS &&
        z > c.minZ - PLAYER_RADIUS &&
        z < c.maxZ + PLAYER_RADIUS,
    );
  }

  // Called every frame. dt = seconds since the last frame.
  update(dt) {
    let forward = 0;
    let strafe = 0;
    if (this.locked) {
      if (this.keys.has('KeyW')) forward += 1;
      if (this.keys.has('KeyS')) forward -= 1;
      if (this.keys.has('KeyD')) strafe += 1;
      if (this.keys.has('KeyA')) strafe -= 1;
    }

    const moving = forward !== 0 || strafe !== 0;
    if (moving) {
      const sprinting =
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
      // Turn "forward/sideways" input into a world direction using the yaw.
      const len = Math.hypot(forward, strafe);
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const dx = ((-sin * forward + cos * strafe) / len) * speed * dt;
      const dz = ((-cos * forward - sin * strafe) / len) * speed * dt;

      // Move one axis at a time, so you slide along walls instead of sticking.
      if (!this.blocked(this.x + dx, this.z)) this.x += dx;
      if (!this.blocked(this.x, this.z + dz)) this.z += dz;
      this.bobTime += dt * (sprinting ? 14 : 9);
    }

    // A small up-and-down head bob while walking.
    const bob = moving ? Math.sin(this.bobTime) * 0.05 : 0;
    this.camera.position.set(this.x, EYE_HEIGHT + bob, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }
}

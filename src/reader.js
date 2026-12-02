// Reading up close: look at a panel, sign or door and press E to see its text
// in a sharp 2D window. This is the fallback for text that's hard to read at
// PS1 resolution.

import * as THREE from 'three';

const READ_DISTANCE = 5; // meters

export class Reader {
  constructor(camera, controls) {
    this.camera = camera;
    this.controls = controls;
    this.readables = [];
    this.target = null;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = READ_DISTANCE;
    this.center = new THREE.Vector2(0, 0);

    this.hint = document.getElementById('hint');
    this.overlay = document.getElementById('reader');
    this.kicker = this.overlay.querySelector('.reader-kicker');
    this.heading = this.overlay.querySelector('h2');
    this.body = this.overlay.querySelector('.reader-body');
    this.foot = this.overlay.querySelector('.reader-foot');

    document.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat || !controls.locked) return;
      if (this.isOpen) this.close();
      else if (this.target) this.open(this.target);
    });
  }

  get isOpen() {
    return !this.overlay.classList.contains('hidden');
  }

  // Called every frame: what is the player looking at?
  update() {
    this.target = null;
    if (this.controls.locked && !this.isOpen) {
      this.raycaster.setFromCamera(this.center, this.camera);
      const hit = this.raycaster.intersectObjects(this.readables, false)[0];
      this.target = hit?.object.userData.read ?? null;
    }
    if (!this.controls.locked && this.isOpen) this.close();
    this.hint.classList.toggle('hidden', !this.target);
    if (this.target) {
      const verb = this.target.kind === 'door' ? 'Inspect door' : 'Read';
      this.hint.textContent = `[E] ${verb}: ${this.target.title}`;
    }
  }

  open(info) {
    this.body.replaceChildren();
    this.heading.textContent = info.title;
    if (info.kind === 'door') {
      this.kicker.textContent = `Door · ${info.section}`;
      this.foot.textContent = 'Doors open in Milestone 3 · [E] close';
    } else if (info.kind === 'sign') {
      this.kicker.textContent = info.wing ? `Wing ${info.wing}` : info.section ?? 'Sign';
      this.foot.textContent = '[E] close';
    } else {
      this.kicker.textContent = info.section;
      this.foot.textContent = 'Blue words are doors in this room · [E] close';
    }
    // Text is added as plain text (never as HTML), with links highlighted.
    if (info.block) {
      const p = document.createElement('p');
      for (const seg of info.block.segments) {
        const parts = seg.text.split('\n');
        parts.forEach((part, i) => {
          if (i > 0) p.append(document.createElement('br'));
          if (!part) return;
          if (seg.link) {
            const span = document.createElement('span');
            span.className = seg.link === info.title ? 'link current' : 'link';
            span.textContent = part;
            p.append(span);
          } else {
            p.append(part);
          }
        });
      }
      this.body.append(p);
    }
    this.overlay.classList.remove('hidden');
  }

  close() {
    this.overlay.classList.add('hidden');
  }
}

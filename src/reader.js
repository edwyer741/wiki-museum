// Shows what the player is aiming at:
//  - A box in the lower-left corner names the door, sign or text in view,
//    automatically, so wall text doesn't need to be readable in 3D.
//  - Pressing E opens a sharp 2D window with the full text.

import * as THREE from 'three';

// How close you must be for each kind of thing to be named (meters).
const RANGE = { door: 11, sign: 15, text: 6, image: 9, portal: 15 };

// Long captions are shortened in the title box (the E window shows it all).
const shorten = (text, max = 110) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export class Reader {
  constructor(camera, controls) {
    this.camera = camera;
    this.controls = controls;
    this.pickables = []; // things the aim can land on (set by the museum)
    this.target = null;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = Math.max(...Object.values(RANGE));
    this.center = new THREE.Vector2(0, 0);

    this.box = document.getElementById('target');
    this.boxKicker = this.box.querySelector('.target-kicker');
    this.boxTitle = this.box.querySelector('.target-title');
    this.boxAction = this.box.querySelector('.target-action');

    this.overlay = document.getElementById('reader');
    this.kicker = this.overlay.querySelector('.reader-kicker');
    this.heading = this.overlay.querySelector('h2');
    this.body = this.overlay.querySelector('.reader-body');
    this.foot = this.overlay.querySelector('.reader-foot');
    this.onOpen = null; // called when the reader opens (for its sound)
    this.onClose = null; // called when an open reader closes

    document.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat || !controls.locked) return;
      if (this.isOpen) this.close();
      else if (this.target) this.open(this.target);
    });
  }

  get isOpen() {
    return !this.overlay.classList.contains('hidden');
  }

  // Called every frame: what is the player aiming at?
  update() {
    let target = null;
    if (this.controls.locked && !this.isOpen) {
      this.camera.updateMatrixWorld();
      this.raycaster.setFromCamera(this.center, this.camera);
      // The first thing hit counts, so walls block things behind them.
      const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
      const info = hit?.object.userData.read;
      if (info && hit.distance <= RANGE[info.kind]) target = info;
    }
    if (!this.controls.locked && this.isOpen) this.close();
    if (target !== this.target) {
      this.target = target;
      this.showTarget(target);
    }
  }

  showTarget(info) {
    this.box.classList.toggle('hidden', !info);
    if (!info) return;
    if (info.kind === 'door' && info.back) {
      this.boxKicker.textContent = 'Back to';
      this.boxTitle.textContent = info.title;
      this.boxAction.textContent = '[E] see where you came in';
    } else if (info.kind === 'portal') {
      this.boxKicker.textContent = 'Portal';
      this.boxTitle.textContent = 'Back to the rotunda';
      this.boxAction.textContent = '[E] see where this leads';
    } else if (info.kind === 'door') {
      this.boxKicker.textContent = 'Door to';
      this.boxTitle.textContent = info.title;
      this.boxAction.textContent = '[E] see where this link comes from';
    } else if (info.kind === 'sign') {
      // The sign shows a name; aiming adds its size; E (for a wing) lists
      // every subsection.
      this.boxKicker.textContent = info.kicker ?? 'Sign';
      this.boxTitle.textContent = info.title;
      const more = (info.lines?.length ?? 0) > 1 ? ' · [E] see the list' : '';
      this.boxAction.textContent = `${info.hover ?? ''}${more}`;
    } else if (info.kind === 'image') {
      // A borrowed picture comes from another article, so say so.
      this.boxKicker.textContent = info.image?.from ? 'Borrowed image' : 'Image';
      this.boxTitle.textContent = shorten(info.title);
      this.boxAction.textContent = '[E] view full image';
    } else {
      this.boxKicker.textContent = info.section;
      this.boxTitle.textContent = info.title;
      this.boxAction.textContent = '[E] read this paragraph';
    }
  }

  open(info) {
    this.body.replaceChildren();
    this.heading.textContent = info.title;
    if (info.kind === 'door' && info.back) {
      // The sentence in the previous article where you took the door.
      this.kicker.textContent = 'Back door';
      this.foot.textContent = 'Walk through this door to go back · [E] close';
      if (!info.block) this.addLines([`Walk through to go back to ${info.title}.`]);
    } else if (info.kind === 'portal') {
      this.kicker.textContent = 'Portal';
      this.heading.textContent = 'Back to the rotunda';
      this.foot.textContent = 'Walk through to return to the rotunda · [E] close';
      if (info.section) this.addLines([`You'll come out in front of the ${info.section} doorway.`]);
    } else if (info.kind === 'door') {
      this.kicker.textContent = `Door · ${info.section}`;
      this.foot.textContent = 'Walk through the door to visit this article · [E] close';
    } else if (info.kind === 'sign') {
      this.kicker.textContent = info.kicker ?? 'Sign';
      this.foot.textContent = '[E] close';
      this.addLines(info.lines ?? []);
    } else if (info.kind === 'image') {
      this.kicker.textContent = `${info.image?.from ? 'Borrowed image' : 'Image'} · ${info.section}`;
      this.heading.textContent = '';
      this.body.append(this.imageView(info.image));
      this.foot.textContent = '[E] close';
    } else {
      this.kicker.textContent = info.section;
      this.foot.textContent = 'Blue words are doors in this room · [E] close';
    }
    // Text is added as plain text (never as HTML), with links highlighted:
    // the door's own link, or (on a back door) the article you're in.
    const current = info.back ? info.here : info.title;
    if (info.block) {
      const p = document.createElement('p');
      for (const seg of info.block.segments) {
        const parts = seg.text.split('\n');
        parts.forEach((part, i) => {
          if (i > 0) p.append(document.createElement('br'));
          if (!part) return;
          if (seg.link) {
            const span = document.createElement('span');
            span.className = seg.link === current ? 'link current' : 'link';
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
    this.onOpen?.();
  }

  // One paragraph per line, as plain text.
  addLines(lines) {
    for (const line of lines) {
      const p = document.createElement('p');
      p.textContent = line;
      this.body.append(p);
    }
  }

  // The full image with its caption and credit (author, license, source).
  imageView(image) {
    const figure = document.createElement('figure');
    figure.className = 'reader-image';
    const img = document.createElement('img');
    img.src = image.large;
    img.alt = image.caption;
    const caption = document.createElement('figcaption');
    // A borrowed picture's own caption is just its article's name, so
    // explain where it came from instead.
    caption.textContent = image.from
      ? `From the article ${image.from}, through a door in this museum.`
      : image.caption;
    const credit = document.createElement('div');
    credit.className = 'reader-credit';
    const source = document.createElement('a');
    source.href = `https://commons.wikimedia.org/wiki/${encodeURIComponent(image.file.replace(/ /g, '_'))}`;
    source.target = '_blank';
    source.rel = 'noopener';
    source.textContent = 'Wikimedia Commons';
    credit.append(`${image.credit.artist} · ${image.credit.license} · via `, source);
    figure.append(img, caption, credit);
    return figure;
  }

  close() {
    if (!this.isOpen) return;
    this.overlay.classList.add('hidden');
    this.onClose?.();
  }
}

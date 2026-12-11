// The players tracker (top-right) and the finish / give-up notices.
// Plain text only: every piece of player text goes in through textContent.
import { formatTime } from './race.js';
import { bonusText, tripsText } from './screens.js';

const DONE = ['finished', 'gave up'];
const MAX_NOTICES = 3;
const NOTICE_MS = 6000;

function detailFor(p, race) {
  if (p.status === 'finished') return `Finished · ${formatTime(p.time)} · ${tripsText(p.trips)}${bonusText(p.bonus)}`;
  if (p.status === 'gave up') return `Gave up · ${tripsText(p.trips)}${bonusText(p.bonus)}`;
  if (p.status === 'left') return 'Left';
  return `${p.article ?? race?.start} · ${tripsText(p.trips)}`;
}

export function trackerRows(snapshot, meId) {
  return (snapshot?.players ?? [])
    .filter((p) => p.inRace && p.id !== meId)
    .map((p) => ({ id: p.id, name: p.name, detail: detailFor(p, snapshot.race) }));
}

export function newNotices(prev, next, meId) {
  if (!prev) return [];
  const before = new Map((prev.players ?? []).map((p) => [p.id, p.status]));
  const out = [];
  for (const p of next?.players ?? []) {
    if (p.id === meId || !p.inRace || !DONE.includes(p.status)) continue;
    if (DONE.includes(before.get(p.id))) continue;
    out.push(p.status === 'finished'
      ? `${p.name} finished in ${formatTime(p.time)}!`
      : `${p.name} gave up.`);
  }
  return out;
}

const el = (id) => document.getElementById(id);

export function showTracker(rows) {
  const box = el('players');
  const note = box.querySelector('.tracker-note');
  box.textContent = '';
  if (note) box.append(note);
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'player-row';
    const name = document.createElement('div');
    name.className = 'player-name';
    name.textContent = r.name;
    const detail = document.createElement('div');
    detail.className = 'player-detail';
    detail.textContent = r.detail;
    row.append(name, detail);
    box.append(row);
  }
  box.classList.toggle('hidden', rows.length === 0 && !note);
}

// One line of text at the top of the corner (e.g. "Lost the connection").
// null removes it; the box hides again if no rows are left.
export function trackerNote(text) {
  const box = el('players');
  box.querySelector('.tracker-note')?.remove();
  if (text === null || text === undefined) {
    box.classList.toggle('hidden', !box.querySelector('.player-row'));
    return;
  }
  const note = document.createElement('div');
  note.className = 'tracker-note';
  note.textContent = text;
  box.prepend(note);
  box.classList.remove('hidden');
}

export function hideTracker() {
  el('players').classList.add('hidden');
  el('notices').classList.add('hidden');
}

export function showNotice(text, { later = (fn, ms) => setTimeout(fn, ms) } = {}) {
  const box = el('notices');
  const note = document.createElement('div');
  note.className = 'notice';
  note.textContent = text;
  box.append(note);
  box.classList.remove('hidden');
  while (box.querySelectorAll('.notice').length > MAX_NOTICES) {
    box.querySelector('.notice').remove();
  }
  later(() => {
    note.remove();
    if (!box.querySelector('.notice')) box.classList.add('hidden');
  }, NOTICE_MS);
}

// Where #notices sits: on the pause screen it lifts above the Options and
// Sound boxes ('' means the stylesheet's own bottom).
export function noticesBottom({ paused, cornerTop, viewHeight }) {
  return paused && typeof cornerTop === 'number' ? `${viewHeight - cornerTop + 8}px` : '';
}

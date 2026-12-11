// The race-night waiting room and the host's room box. Plain text only:
// every piece of player text goes in through textContent / .value.
import { ROOM_SIZE } from './room-client.js';
import { LEVELS } from './race.js';

const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard', extreme: 'Extreme' };

export const ROOM_TEXT = {
  removed: 'You were removed from this race night.',
  lost: 'Lost the connection to the host. Trying again…',
  full: 'The room is full (8 players).',
  busy: 'Lots of people are joining at once. Try again in a moment.',
  restarted: 'The race night restarted. Join again.',
  badName: 'Pick a name of 1 to 20 letters.',
};

export function pairLine(race) {
  if (!race) return '';
  const level = race.level && LEVELS.includes(race.level) ? ` · ${LEVEL_NAMES[race.level]}` : '';
  return `${race.start} → ${race.goal}${level}`;
}

export function countLine(snapshot) {
  return `Players (${snapshot.players.length}/${ROOM_SIZE})`;
}

export function playerItems(snapshot, meId) {
  return snapshot.players.map((p) => ({
    id: p.id,
    text: p.host ? `${p.name} (host)` : p.name,
    host: !!p.host,
    me: p.id === meId,
  }));
}

// racingHere: this page is racing. A page that isn't (the link reopened
// mid-race) waits for the next race, whatever the server says about "me".
export function statusLine(snapshot, meId, { racingHere = false } = {}) {
  const hostPlayer = snapshot.players.find((p) => p.host);
  const H = hostPlayer ? hostPlayer.name : 'the host';
  if (!snapshot.race) return `Waiting for ${H} to pick a race…`;
  const racing = (p) => p.inRace && p.status === 'racing';
  const me = snapshot.players.find((p) => p.id === meId);
  if (snapshot.players.some(racing) && !(racingHere && me && racing(me))) {
    return "A race is on. You'll join the next one.";
  }
  return `Waiting for ${H} to start…`;
}

const $ = (id) => document.getElementById(id);
const show = (el, on = true) => el.classList.toggle('hidden', !on);
const q = (sel) => document.querySelector(sel);

const lock = (input, btn, on) => { input.disabled = on; btn.disabled = on; };

// One join at a time: from submit until the answer the form is shut. A
// successful join leaves it shut (the waiting room replaces it); an error
// shows the form again (showJoin), and a throw reopens it here.
let joinBusy = false;

export function showJoin({ name = '', note = '', onJoin }) {
  const input = $('name-input');
  input.value = name;
  $('waiting-note').textContent = note;
  show($('join-form'));
  show(q('.waiting-players'), false);
  show(q('.waiting-status'), false);
  show($('rename-row'), false);
  const btn = $('join-btn');
  joinBusy = false;
  lock(input, btn, false);
  const go = async () => {
    const v = input.value.trim();
    if (joinBusy || !v) return;
    joinBusy = true;
    lock(input, btn, true);
    try {
      await onJoin(v);
    } catch {
      joinBusy = false;
      lock(input, btn, false);
    }
  };
  btn.onclick = go;
  input.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  show($('waiting'));
}

// One rename at a time, across redraws: shut from submit until the answer.
let renameBusy = false;

export function showWaiting(snapshot, meId, { name, onRename, racingHere = false } = {}) {
  show($('join-form'), false);
  q('.waiting-pair').textContent = pairLine(snapshot.race);
  q('.waiting-count').textContent = countLine(snapshot);
  const list = q('.waiting-players');
  list.textContent = '';
  playerItems(snapshot, meId).forEach((p, i) => {
    if (i) list.appendChild(document.createTextNode(' · '));
    const span = document.createElement('span');
    span.textContent = p.text;
    if (p.me) span.className = 'me';
    list.appendChild(span);
  });
  show(list);
  const status = q('.waiting-status');
  status.textContent = statusLine(snapshot, meId, { racingHere });
  show(status);

  const row = $('rename-row');
  if (onRename) {
    const input = $('rename-input');
    const btn = $('rename-btn');
    if (!renameBusy) input.value = name ?? '';
    lock(input, btn, renameBusy);
    const go = async () => {
      const v = input.value.trim();
      if (renameBusy || !v || v === name) return;
      renameBusy = true;
      lock(input, btn, true);
      try {
        await onRename(v);
      } catch { /* shown by the caller */ }
      renameBusy = false;
      lock(input, btn, false);
    };
    btn.onclick = go;
    input.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    show(row);
  } else {
    show(row, false);
  }
  show($('waiting'));
}

export function startLabel(snapshot) {
  const n = snapshot.players.filter((p) => p.inRace && (p.status === 'racing' || p.status === 'left')).length;
  return n ? `Start race for everyone (${n} still racing)` : 'Start race for everyone';
}

export function showHostRoom(snapshot, meId, { invite, onRemove, onRename }) {
  const box = $('room-host');
  q('.invite-line').textContent = invite || 'Opening the invite link…';
  $('copy-invite').disabled = !invite;
  const me = snapshot.players.find((p) => p.id === meId);
  const nameInput = $('host-name-input');
  if (me && document.activeElement !== nameInput) nameInput.value = me.name;
  nameInput.onchange = () => {
    const v = nameInput.value.trim();
    if (v) onRename(v);
  };
  const list = q('.room-players');
  list.textContent = '';
  const count = document.createElement('div');
  count.className = 'room-count';
  count.textContent = countLine(snapshot);
  list.appendChild(count);
  for (const p of playerItems(snapshot, meId)) {
    const row = document.createElement('div');
    row.className = 'room-player';
    const label = document.createElement('span');
    label.textContent = p.text;
    row.appendChild(label);
    if (!p.host) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Remove';
      btn.onclick = () => onRemove(p.id);
      row.appendChild(btn);
    }
    list.appendChild(row);
  }
  $('start-race').textContent = startLabel(snapshot);
  show(box);
}

export function showCountdown(n) {
  const el = $('countdown');
  if (n === null || n === undefined) { show(el, false); return; }
  el.textContent = String(n);
  show(el);
}

export function showRoomMessage(text, { hideJoin = false } = {}) {
  $('waiting-note').textContent = text ?? '';
  if (hideJoin) {
    show($('join-form'), false);
    show($('rename-row'), false); // removed: Change name would seat them again
  }
  show($('waiting'));
}

export function hideRoom() {
  show($('waiting'), false);
  show($('countdown'), false);
}

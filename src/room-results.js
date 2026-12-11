// The race-night results list on the win screen. Plain text only: every
// piece of player text goes in through textContent.
import { formatTime } from './race.js';
import { bonusText, tripsText } from './screens.js';

const RANK = { finished: 0, racing: 1, 'gave up': 2, left: 3 };

function detailFor(p) {
  if (p.status === 'finished') return `${formatTime(p.time)} · ${tripsText(p.trips)}${bonusText(p.bonus)}`;
  if (p.status === 'gave up') return `gave up · ${tripsText(p.trips)}${bonusText(p.bonus)}`;
  if (p.status === 'left') return 'left';
  return 'racing';
}

export function resultRows(snapshot, meId) {
  const people = (snapshot?.players ?? [])
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.inRace)
    .sort((a, b) => {
      const ra = RANK[a.p.status] ?? 1;
      const rb = RANK[b.p.status] ?? 1;
      if (ra !== rb) return ra - rb;
      if (ra === 0 && a.p.time !== b.p.time) return a.p.time - b.p.time;
      return a.i - b.i;
    });
  let place = 0;
  let prevTime = null;
  return people.map(({ p }, i) => {
    let label = '–';
    if (p.status === 'finished') {
      if (p.time !== prevTime) place = i + 1;
      prevTime = p.time;
      label = `${place}.`;
    }
    return {
      id: p.id,
      place: label,
      name: p.id === meId ? `${p.name} (you)` : p.name,
      detail: detailFor(p),
      route: Array.isArray(p.route) ? p.route : null,
      more: p.routeMore ?? 0,
    };
  });
}

// True once everyone in the race is finished, gave up or left. Someone who
// left doesn't hold the rest back; players not in the race don't count.
export function everyoneDone(snapshot) {
  const inRace = (snapshot?.players ?? []).filter((p) => p.inRace);
  return inRace.length > 0 && inRace.every((p) => p.status !== 'racing');
}

// A done player's route: every room in order, and how many past the cap.
export function routeText(route, more) {
  const text = route.join(' → ');
  return more > 0 ? `${text} … and ${more} more` : text;
}

// Which players' routes are open, per results box, so a live redraw keeps them open.
const openRoutes = new WeakMap();

const mainBox = () => document.getElementById('room-results');

// Draws into the win screen's box by default; the pause screen passes its own.
export function showResults(rows, box = mainBox()) {
  const list = box.querySelector('.room-results-list');
  list.textContent = '';
  if (!openRoutes.has(box)) openRoutes.set(box, new Set());
  const open = openRoutes.get(box);
  for (const r of rows) {
    const li = document.createElement('li');
    for (const [cls, text] of [['result-place', r.place], ['result-name', r.name], ['result-detail', r.detail]]) {
      const el = document.createElement(cls === 'result-name' && r.route ? 'button' : 'span');
      el.className = cls;
      el.textContent = text;
      li.append(el);
    }
    if (r.route) {
      const name = li.querySelector('.result-name');
      const route = document.createElement('div');
      route.className = 'result-route';
      route.textContent = routeText(r.route, r.more);
      const show = (on) => {
        route.classList.toggle('hidden', !on);
        name.setAttribute('aria-expanded', String(on));
      };
      name.type = 'button';
      show(open.has(r.id));
      name.addEventListener('click', () => {
        if (open.has(r.id)) open.delete(r.id); else open.add(r.id);
        show(open.has(r.id));
      });
      li.append(route);
    }
    list.append(li);
  }
  box.classList.remove('hidden');
}

// After you go back into the museum, a results name must not keep focus, or
// Space and Enter would toggle a hidden route.
export function letGoOfFocus(el) {
  if (el?.closest?.('.room-results')) el.blur();
}

export function hideResults(box = mainBox()) {
  box.classList.add('hidden');
}

// One line at the top of the results (the players corner is hidden on the
// win screen), e.g. when the connection to the host is lost. null removes
// it. showResults only redraws the list, so the line stays. It goes in every
// results box, so the pause screen says it too.
export function resultsNote(text) {
  for (const box of document.querySelectorAll('.room-results')) {
    let note = box.querySelector('.results-note');
    if (text === null || text === undefined) {
      note?.remove();
      continue;
    }
    if (!note) {
      note = document.createElement('div');
      note.className = 'results-note';
      box.prepend(note);
    }
    note.textContent = text;
  }
}

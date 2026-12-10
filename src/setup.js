// The race setup screen: pick a start and a goal, or roll random ones, and
// see how hard the race is before starting.
//
// The questions (does this article exist, how far apart are these two, give
// me a random one) are answered by the race server on the host's PC, which
// also serves this page. On GitHub Pages there's no server: friends open a
// race link instead, which carries the answers with it.
import { makeRaceLink, LEVELS } from './race.js';

const $ = (id) => document.getElementById(id);
const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard', extreme: 'Extreme' };

async function api(path) {
  const res = await fetch(`./api/${path}`, { cache: 'no-store' });
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('json')) throw new Error('no server');
  const body = await res.json();
  if (!res.ok) throw Object.assign(new Error(body.error ?? 'Error'), { status: res.status });
  return body;
}

// Is the race server there? (It isn't on GitHub Pages or the dev server.)
export async function findServer() {
  try {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 3000);
    const res = await fetch('./api/info', { cache: 'no-store', signal: controller.signal });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function statsLine(race) {
  // (The note already says "Start and goal are the same article.")
  if (race.start && race.start === race.goal) return '';
  if (race.connected === false) return "These articles don't connect";
  if (race.trips == null) return '';
  const trips = `${race.trips} ${race.trips === 1 ? 'trip' : 'trips'}`;
  const routes = race.routes == null ? '' : ` · ${race.routes >= 10000 ? '10,000+' : race.routes.toLocaleString()} ${race.routes === 1 ? 'route' : 'routes'}`;
  const level = race.level ? ` · ${LEVEL_NAMES[race.level]}` : '';
  return `Shortest path: ${trips}${routes}${level}`;
}

// Shows the setup. `race` is a race from the address bar (or null);
// `info` is the server's answer to /api/info (or null: no server).
// `daily`: today's race (daily.js todaysRace), or null: no box.
// Calls onStart(race) when Start race (or Play today's race) is pressed.
// `room`: { onPick(race) } while the host sets up a race night (host's view
// only): the daily button fills the pair in, and every ready pair is offered
// to the room through onPick (which may answer false, or a promise of it,
// when the room refused the pair: Start then stays off until one is taken).
export function showSetup({ race, info, daily = null, onStart, room = null }) {
  if (!info) room = null; // friends' view: exactly as today
  const setup = $('setup');
  const startInput = $('start-input');
  const goalInput = $('goal-input');
  const stats = $('race-stats');
  const note = $('setup-note');
  const startBtn = $('start-race');
  const copyBtn = $('copy-link');
  setup.classList.remove('hidden');
  setup.addEventListener('click', (e) => e.stopPropagation());
  setup.addEventListener('keydown', (e) => e.stopPropagation());
  startBtn.textContent = room ? 'Start race for everyone' : 'Start race';

  let current = race; // the pair as rated, ready to start
  let level = 'medium';
  const last = new Map(); // each title field's text as last looked up
  // Code (not typing) writes the pair: remember it so retyping an old title is seen as a change.
  const fill = (s, g) => {
    startInput.value = s;
    goalInput.value = g;
    last.set(startInput, s);
    last.set(goalInput, g);
  };
  const ask = { n: 0 }; // only the newest answer counts

  const showNote = (text) => {
    note.textContent = text ?? '';
    note.classList.toggle('hidden', !text);
  };
  // A race night: onPick answers false when the room refused the pair. Then
  // friends still hold the old one, so Start stays off until an offer is taken.
  let offered = true;
  let offers = 0; // only the newest offer's answer counts
  const REFUSED = "Couldn't offer this race to the room.";
  const ready = (r) => {
    current = r;
    stats.textContent = r ? statsLine(r) || ' ' : ' ';
    const ok = Boolean(r && r.connected !== false && r.start && r.goal && r.start !== r.goal);
    startBtn.disabled = !ok || !offered;
    copyBtn.disabled = !ok || !info;
    if (ok && room) {
      const n = ++offers;
      Promise.resolve(room.onPick(r)).then((took) => {
        if (n !== offers) return;
        offered = took !== false;
        if (current === r) startBtn.disabled = !offered;
        if (!offered) showNote(REFUSED);
        else if (note.textContent === REFUSED) showNote('');
      });
    }
  };
  showDaily(daily, onStart, room && ((d) => {
    ask.n++; // a measurement still in flight must not overwrite the daily pair
    fill(d.start, d.goal);
    if (d.level && LEVELS.includes(d.level)) {
      level = d.level;
      for (const b of setup.querySelectorAll('.level')) b.classList.toggle('selected', b.dataset.level === level);
    }
    showNote('');
    ready(d);
  }));

  // --- Friends' view: a race link, no server. Everything is fixed. ---
  if (!info) {
    for (const el of setup.querySelectorAll('.dice, .levels')) el.classList.add('hidden');
    startInput.readOnly = true;
    goalInput.readOnly = true;
    copyBtn.classList.add('hidden');
    if (race) {
      startInput.value = race.start;
      goalInput.value = race.goal;
      ready(race);
      if (race.start === race.goal) showNote('Start and goal are the same article.');
      $('map-date').textContent = '';
    } else {
      setup.querySelectorAll('.setup-row').forEach((r) => r.classList.add('hidden'));
      stats.textContent = '';
      showNote(daily
        ? "Making your own race needs the host's PC."
        : "Race setup needs the link map running on the host's PC. Ask the host for a race link.");
    }
    startBtn.addEventListener('click', () => current && onStart(current));
    return;
  }

  // --- Host's view: the server answers questions. ---
  const date = info.dumpDate ? new Date(info.dumpDate) : null;
  $('map-date').textContent = date && !Number.isNaN(date.getTime())
    ? `Link map from ${date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
    : '';

  const rate = async () => {
    const s = startInput.value.trim();
    const g = goalInput.value.trim();
    if (!s || !g) return ready(null);
    const n = ++ask.n;
    stats.textContent = 'Measuring…';
    try {
      const r = await api(`rate?${new URLSearchParams({ start: s, goal: g })}`);
      if (n !== ask.n) return;
      fill(r.start, r.goal);
      showNote(r.start === r.goal ? 'Start and goal are the same article.' : '');
      ready(r);
    } catch (err) {
      if (n !== ask.n) return;
      showNote(err.message);
      ready(null);
    }
  };

  // Typing a title: look it up when you leave the field or press Enter.
  for (const input of [startInput, goalInput]) {
    last.set(input, input.value);
    const settle = async () => {
      const text = input.value.trim();
      if (text === last.get(input)) return;
      last.set(input, text);
      if (!text) return ready(null);
      const n = ++ask.n;
      try {
        const title = (await api(`lookup?${new URLSearchParams({ title: text })}`)).title;
        if (n !== ask.n) return; // a newer fill or edit took over
        input.value = title;
        last.set(input, title);
        showNote('');
        await rate();
      } catch (err) {
        if (n !== ask.n) return;
        showNote(err.message);
        ready(null);
      }
    };
    input.addEventListener('change', settle);
    // While a title is being typed, the old pair can't be started or copied.
    input.addEventListener('input', () => {
      ask.n++;
      showNote('');
      ready(null);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') settle();
    });
  }

  for (const btn of setup.querySelectorAll('.level')) {
    btn.addEventListener('click', () => {
      level = btn.dataset.level;
      for (const b of setup.querySelectorAll('.level')) b.classList.toggle('selected', b === btn);
    });
  }

  // Random picks: one side (keeping the other) or both.
  const roll = async (side) => {
    const params = new URLSearchParams({ level });
    if (side === 'start' && goalInput.value.trim()) params.set('goal', goalInput.value.trim());
    if (side === 'goal' && startInput.value.trim()) params.set('start', startInput.value.trim());
    const n = ++ask.n;
    stats.textContent = 'Rolling…';
    try {
      const r = await api(`random?${params}`);
      if (n !== ask.n) return;
      if (!r.connected) {
        showNote(r.error ?? 'No connected article found.');
        return ready(null);
      }
      fill(r.start, r.goal);
      showNote(r.exact ? '' : `No ${LEVEL_NAMES[level]} match found: this is the closest.`);
      ready(r);
    } catch (err) {
      if (n !== ask.n) return;
      showNote(err.message);
      ready(null);
    }
  };
  for (const btn of setup.querySelectorAll('.dice')) btn.addEventListener('click', () => roll(btn.dataset.side));
  $('random-pair').addEventListener('click', () => roll('both'));

  copyBtn.addEventListener('click', async () => {
    if (!current) return;
    const link = makeRaceLink(current);
    try {
      await navigator.clipboard.writeText(link);
      copyBtn.textContent = 'Copied!';
    } catch {
      window.prompt('Copy this race link:', link);
    }
    setTimeout(() => (copyBtn.textContent = 'Copy race link'), 1500);
  });
  startBtn.addEventListener('click', () => current && onStart(current));

  // A race link opened on the host's PC: fill it in and measure it.
  if (race) {
    fill(race.start, race.goal);
    if (race.level && LEVELS.includes(race.level)) {
      level = race.level;
      for (const b of setup.querySelectorAll('.level')) b.classList.toggle('selected', b.dataset.level === level);
    }
    rate();
  } else {
    ready(null);
  }
}

// The daily box at the top of the setup: shown only when there's a pair today.
// `fillIn`: in a race night, the button fills the pair in instead of starting.
function showDaily(daily, onStart, fillIn = null) {
  const box = $('daily');
  box.classList.toggle('hidden', !daily);
  $('play-daily').textContent = fillIn ? "Use today's race" : "Play today's race";
  if (!daily) return;
  const level = daily.level ? ` · ${LEVEL_NAMES[daily.level]}` : '';
  box.querySelector('.daily-title').textContent = `Today's race · ${daily.day}${level}`;
  box.querySelector('.daily-pair').textContent = `${daily.start} → ${daily.goal}`;
  $('play-daily').onclick = () => (fillIn ? fillIn(daily) : onStart(daily));
}

export function hideSetup() {
  $('setup').classList.add('hidden');
}

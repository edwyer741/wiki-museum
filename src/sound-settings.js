// The player's sound settings: mute, and the sound-effects and music volumes.
// Sound is opt-in: the game opens muted on every load and every refresh.
// The one exception is a reload the game itself asks for ("New race", "Leave
// race"): if sound was on, it stays on (a note in sessionStorage, used once).
// The two volumes are remembered between visits.

const KEY = 'wikiMuseum.sound';
const ON_KEY = 'wikiMuseum.soundOn';
const DEFAULTS = { sfx: 60, music: 40 };

// Volumes snap to six stops: 0 (off), 20, 40, 60, 80 and 100.
export function snapVolume(value) {
  const n = Math.round(Number(value) / 20) * 20;
  return Math.min(100, Math.max(0, n));
}

function load(storage) {
  try {
    return JSON.parse(storage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

// A saved volume counts only if it's a real number.
function savedVolume(saved, kind) {
  const v = saved?.[kind];
  return typeof v === 'number' && Number.isFinite(v) ? snapVolume(v) : DEFAULTS[kind];
}

// Before a reload the game asks for: keep sound on if it's on now.
export function rememberSoundOn(session, settings) {
  if (settings.muted) return;
  try {
    session.setItem(ON_KEY, '1');
  } catch {
    // storage blocked: the reload just opens muted
  }
}

// Reads and clears the note left by rememberSoundOn.
function takeSoundOn(session) {
  if (!session) return false;
  try {
    const on = session.getItem(ON_KEY) === '1';
    session.removeItem(ON_KEY);
    return on;
  } catch {
    return false;
  }
}

export function createSoundSettings(storage, session) {
  const saved = load(storage);
  const listeners = [];
  const settings = {
    muted: !takeSoundOn(session),
    sfx: savedVolume(saved, 'sfx'),
    music: savedVolume(saved, 'music'),
    setMuted(muted) {
      settings.muted = Boolean(muted);
      changed();
    },
    // Moving a volume is a clear choice to hear it, so it also unmutes.
    setVolume(kind, value) {
      settings[kind] = snapVolume(value);
      settings.muted = false;
      try {
        storage.setItem(KEY, JSON.stringify({ sfx: settings.sfx, music: settings.music }));
      } catch {
        // storage full or blocked: the volume still works for this visit
      }
      changed();
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
  function changed() {
    for (const fn of listeners) fn(settings);
  }
  return settings;
}

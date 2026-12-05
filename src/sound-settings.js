// The player's sound settings: mute, and the sound-effects and music volumes.
// Sound is opt-in: the game always opens muted, every load and every refresh.
// The two volumes are remembered between visits; mute never is.

const KEY = 'wikiMuseum.sound';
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

export function createSoundSettings(storage) {
  const saved = load(storage);
  const listeners = [];
  const settings = {
    muted: true,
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

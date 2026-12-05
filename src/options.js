// The player's options: mouse sensitivity, field of view, head bob and
// invert mouse. They start at the game as it was before options existed,
// and are remembered between visits.

const KEY = 'wikiMuseum.options';
export const OPTION_DEFAULTS = { sensitivity: 5, fov: 70, headBob: true, invert: false };

// Each number snaps to its stops: sensitivity 1–9, field of view 60°–90° in 5s.
const RANGES = {
  sensitivity: { min: 1, max: 9, step: 1 },
  fov: { min: 60, max: 90, step: 5 },
};

function snap(name, value) {
  const { min, max, step } = RANGES[name];
  const n = Math.round(Number(value) / step) * step;
  return Math.min(max, Math.max(min, n));
}

// A saved value counts only if it's the right kind.
function clean(name, value) {
  if (name in RANGES) {
    return typeof value === 'number' && Number.isFinite(value) ? snap(name, value) : OPTION_DEFAULTS[name];
  }
  return typeof value === 'boolean' ? value : OPTION_DEFAULTS[name];
}

function load(storage) {
  try {
    return JSON.parse(storage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

// How much faster than the old speed: sensitivity 5 is 1, each stop 1.25 times.
export function lookScale(sensitivity) {
  return 1.25 ** (sensitivity - 5);
}

export function createOptions(storage) {
  const saved = load(storage);
  const listeners = [];
  const options = {
    set(name, value) {
      options[name] = name in RANGES ? snap(name, value) : Boolean(value);
      try {
        const { sensitivity, fov, headBob, invert } = options;
        storage.setItem(KEY, JSON.stringify({ sensitivity, fov, headBob, invert }));
      } catch {
        // storage full or blocked: the option still works for this visit
      }
      for (const fn of listeners) fn(options);
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
  for (const name of Object.keys(OPTION_DEFAULTS)) options[name] = clean(name, saved?.[name]);
  return options;
}

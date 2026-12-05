import { saveState, clearState } from './race.js';

// Saves the game's state, until the player chooses to leave. After leave(),
// nothing is saved again: the page-close save would otherwise write the
// race straight back while the page reloads, and the race would return.
// snapshot(): the state to save, or null to skip this save.
export function createSaver(storage, snapshot) {
  let left = false;
  return {
    save() {
      if (left) return;
      const state = snapshot();
      if (state != null) saveState(storage, state);
    },
    leave() {
      left = true;
      clearState(storage);
    },
  };
}

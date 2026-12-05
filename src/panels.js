// The sound box and the "Leave this race?" box on the pause screen, and
// the click sound for the screens' buttons.
// Clicks inside either box stop there: a click that reached the pause
// screen would lock the mouse and drop you back into the game.

const keepInside = (el) => el.addEventListener('click', (e) => e.stopPropagation());

// Wires the sound box to the settings (sound-settings.js), both ways.
export function bindSoundBox(root, settings) {
  const box = root.getElementById('sound-box');
  const mute = root.getElementById('mute');
  const sliders = { sfx: root.getElementById('sfx-volume'), music: root.getElementById('music-volume') };
  keepInside(box);

  function show() {
    box.classList.toggle('muted', settings.muted);
    mute.textContent = settings.muted ? '🔇 Sound off' : '🔊 Sound on';
    for (const [kind, slider] of Object.entries(sliders)) {
      slider.value = String(settings[kind]);
      slider.parentNode.querySelector('.pct').textContent = `${settings[kind]}%`;
    }
  }

  mute.addEventListener('click', () => settings.setMuted(!settings.muted));
  for (const [kind, slider] of Object.entries(sliders)) {
    slider.addEventListener('input', () => settings.setVolume(kind, slider.value));
  }
  settings.onChange(show);
  show();
}

// The leave box. Its buttons are wired once; each opening sets what
// "Leave race" does.
let leaveBox = null;
let onLeave = null;

function closeLeaveBox() {
  leaveBox.classList.add('hidden');
  onLeave = null;
}

function setUpLeaveBox() {
  leaveBox = document.getElementById('leave-box');
  keepInside(leaveBox);
  document.getElementById('leave-cancel').addEventListener('click', closeLeaveBox);
  document.getElementById('leave-confirm').addEventListener('click', () => {
    const leave = onLeave;
    closeLeaveBox();
    leave?.();
  });
  // Esc means keep racing (only while the box is open).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || leaveBox.classList.contains('hidden')) return;
    e.stopPropagation();
    closeLeaveBox();
  });
}

// prompt: { title, line } from leavePrompt (screens.js).
export function openLeaveBox(prompt, { onLeave: leave }) {
  if (!leaveBox) setUpLeaveBox();
  leaveBox.querySelector('.leave-title').textContent = prompt.title;
  leaveBox.querySelector('.leave-line').textContent = prompt.line;
  onLeave = leave;
  leaveBox.classList.remove('hidden');
  document.getElementById('leave-cancel').focus();
}

// Every button on the start/pause screen (the race setup included), the win
// screen and the leave box plays `play('click')`. The listener runs in the
// capture phase, before the race setup's handlers stop clicks from going
// further.
const CLICKY = '#start-screen button, #win button, #leave-box button';
export function bindClickSounds(root, play) {
  root.addEventListener(
    'click',
    (e) => {
      const button = e.target.closest?.('button');
      // Played just after the button does its job (this listener runs
      // first), so the click that turns sound on is heard.
      if (button?.matches(CLICKY)) setTimeout(() => play('click'), 0);
    },
    true,
  );
}

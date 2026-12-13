// Entry point: loads an article, builds its museum, runs the game loop, and
// handles traveling through doors to other articles. Also runs races (the
// rules themselves are in race.js, the setup screen in setup.js).
//
// The address bar decides what happens:
//   ?start=Camera&goal=Nikon&…   a race (from a race link)
//   ?article=Tea                 just explore one article (for testing)
//   nothing                      the race setup screen

import * as THREE from 'three';
import { ps1Uniforms } from './ps1.js';
import { fetchArticle, currentTitle } from './wiki.js';
import { buildMuseum } from './museum.js';
import { PlayerControls } from './controls.js';
import { Reader } from './reader.js';
import { skyTexture, SKY_HORIZON } from './textures.js';
import { seaPanorama, canShowSea } from './landscape.js';
import {
  readRaceLink, makeRaceLink, newRun, beginTimer, recordTrip, elapsed, isGoal, giveUp,
  formatTime, loadState, spotIsClear, lineIsClear,
} from './race.js';
import { createSaver } from './saver.js';
import { createSoundSettings, rememberSoundOn } from './sound-settings.js';
import { createSound } from './sound.js';
import { bindSoundBox, openLeaveBox, bindClickSounds, bindOptionsBox } from './panels.js';
import { createOptions, lookScale } from './options.js';
import { routeHeading, enterLabel, leavePrompt, giveUpPrompt, shownRoutes, giveUpShown } from './screens.js';
import { routesFromHere } from './give-up.js';
import { findServer, showSetup, hideSetup, statsLine } from './setup.js';
import { loadDaily, todaysRace } from './daily.js';
import { createRoomClient, findRoom, roomRace } from './room-client.js';
import * as roomView from './room-view.js';
import { createRoomNight, declineRace, declinedRace, clearDeclined } from './room-night.js';
import { trackerRows, newNotices, showTracker, showNotice, noticesBottom, trackerNote } from './race-tracker.js';
import { resultRows, showResults, hideResults, resultsNote, everyoneDone, letGoOfFocus } from './room-results.js';
import { pickBonusGoal, isBonusGoal, BONUS_TEXT } from './bonus-goals.js';

// The game draws at this many pixels tall, then CSS stretches it to fit the
// window. 240 is the classic PS1 height.
const INTERNAL_HEIGHT = 240;

// Outside is a bright, warm sky (the scene's background, seen through
// windows and skylights). The fog is its horizon color, so distant things
// fade into a warm haze that blends into the sky.
const FOG_COLOR = new THREE.Color().setRGB(...SKY_HORIZON.map((v) => v / 255), THREE.SRGBColorSpace);

const FADE_MS = 350; // must match the #transition fade in style.css
const MIN_TRANSITION_MS = 900; // the title card stays up at least this long

const canvas = document.getElementById('game');
const startScreen = document.getElementById('start-screen');
const statusText = document.getElementById('status');
const enterText = document.getElementById('enter');
const pathText = document.getElementById('path');
const raceStatus = document.getElementById('race-status');
const leaveRace = document.getElementById('leave-race');
const giveUpButton = document.getElementById('give-up');
const winScreen = document.getElementById('win');
const sourceLink = document.getElementById('source-link');
const transition = document.getElementById('transition');
const transitionKicker = transition.querySelector('.transition-kicker');
const transitionTitle = transition.querySelector('.transition-title');

// stencil: the sea outside shows only through window panes (landscape.js).
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: true });
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const sky = skyTexture();
sky.mapping = THREE.EquirectangularReflectionMapping;
scene.background = sky;
scene.fog = new THREE.Fog(FOG_COLOR, 6, 28);
// The calm sea outside, seen only through the windows (kept around the camera).
const sea = seaPanorama();
if (canShowSea(renderer.getContext())) scene.add(sea);

const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.1, 60);
scene.add(camera);

// The player carries a warm lantern, so nearby walls are always lit.
// (decay 0 = even glow that fades out by 14 m, so walls never blow out to
// white when you stand right next to them.)
const lantern = new THREE.PointLight(0xffd8a0, 1.4, 14, 0);
camera.add(lantern);

const player = new PlayerControls(camera, canvas);
const reader = new Reader(camera, player);
let museum = null;

// The articles visited so far, in order. Each entry also remembers which
// door you left it through, so going back puts you in front of that door.
//   [{ title: 'Octopus', door: 'Squid' }, { title: 'Squid', door: null }]
const path = [];

// The race being run, if any: { race, startedAt, trips, finished } (race.js).
let run = null;

// The race night's race, once it starts or is stepped back into after a
// refresh: { client, meId, run, friend, snapshot } (snapshot: the room's
// newest, for the results). Null in solo play, and once removed from the
// room, so those never report. (Not `roomRace`: that name is room-client's
// pair-to-race function.)
let nightRace = null;
// Tell the room what this player did. Only for the room's own run; the answer
// is ignored, so the game never waits on it.
function reportRoom(type, body) {
  if (!nightRace || run !== nightRace.run) return;
  nightRace.client.report(type, body);
}

// Exploring after a race night race (Keep exploring): run is gone, but the
// night's run is still there, finished.
function nightExplorer() {
  return run === null && Boolean(nightRace?.run?.finished);
}
// Bonus goals while exploring after a race night race (bonus-goals.js):
// { goal, count, picking, toldDone }. Null until Keep exploring starts it,
// and always in solo play.
let bonus = null;
const pauseResults = document.getElementById('pause-results');

// Picks the next bonus goal from `article` (an article or a promise of one)
// in the background. Returns the goal, or null when none was found or the
// bonus play ended meanwhile (then nothing is touched).
async function pickFrom(article) {
  const mine = bonus;
  mine.picking = true;
  mine.goal = null;
  let goal = null;
  // Never the room behind your back door: you can see it from here.
  const back = path.at(-2)?.title;
  try {
    goal = await pickBonusGoal(await article, { getArticle, avoid: back ? [back] : [] });
  } catch {
    goal = null; // no goal: the next article entered tries again
  }
  if (bonus !== mine || !nightExplorer()) return null;
  mine.goal = goal;
  mine.picking = false;
  updateHud();
  return goal;
}

// Articles already downloaded this session (so going back is instant).
const cache = new Map();

async function getArticle(title) {
  if (cache.has(title)) return cache.get(title);
  const article = await fetchArticle(title);
  cache.set(title, article);
  cache.set(article.title, article); // also under its real title (redirects)
  return article;
}

// --- Start screen ---------------------------------------------------------

startScreen.addEventListener('click', (e) => {
  // Scrolling the race night results (dragging their scrollbar) is not a
  // click to enter.
  if (e.target.closest('.room-results')) return;
  if (museum && !run?.finished) player.lock();
});
player.onLockChange = (locked) => {
  startScreen.classList.toggle('hidden', locked || !winScreen.classList.contains('hidden'));
  placeNotices();
  if (locked) letGoOfFocus(document.activeElement);
  // The race clock starts the first time you step into the start museum.
  if (locked && run && !run.finished) beginTimer(run, Date.now());
  sound.setInMuseum(locked); // the room hum: only while you're in the museum
  showPath();
};

// Fills a list with steps: [{ title, back }].
function fillSteps(list, steps) {
  list.replaceChildren(
    ...steps.map((p) => {
      const li = document.createElement('li');
      const step = document.createElement('span');
      step.className = p.back ? 'step back' : 'step';
      step.textContent = p.title;
      li.append(step);
      return li;
    }),
  );
}

// The pause screen's trail: in a race, every trip (backtracks marked);
// otherwise the articles you've walked through.
function raceSteps() {
  return [{ title: run.race.start, back: false }, ...run.trips];
}

function showPath() {
  const list = pathText.querySelector('.path-list');
  pathText.querySelector('.path-heading').textContent = routeHeading(run);
  enterText.textContent = enterLabel(run);
  if (run && !run.finished) {
    fillSteps(list, raceSteps());
    pathText.classList.toggle('hidden', run.trips.length === 0);
    showRaceTime();
    raceStatus.classList.remove('hidden');
    giveUpButton.classList.toggle('hidden', !giveUpShown(run, traveling));
  } else {
    fillSteps(list, path);
    pathText.classList.toggle('hidden', path.length < 2);
    raceStatus.classList.add('hidden');
    giveUpButton.classList.add('hidden');
  }
  // Always a way back to the setup once a museum is open: in a race, after
  // one (Keep exploring), or just exploring.
  leaveRace.classList.remove('hidden');
  placeTracker();
}

// The route tracker sits at the very top of the pause screen, unless the
// HUD (a long article name, a small window) leaves no room beside it: then
// it moves to just below the HUD. The centered column moves down to stay
// clear of it either way.
const GAP = 16;
const playersBox = document.getElementById('players');
const noticesBox = document.getElementById('notices');
const cornerBoxes = document.getElementById('corner-boxes');
// On the pause screen the notices sit just above the Options and Sound boxes.
function placeNotices() {
  noticesBox.style.bottom = noticesBottom({
    paused: !startScreen.classList.contains('hidden'),
    cornerTop: cornerBoxes?.getBoundingClientRect().top,
    viewHeight: innerHeight,
  });
}
function placeTracker() {
  placeNotices();
  pathText.style.top = `${GAP}px`;
  const hudBox = document.getElementById('hud');
  const mine = pathText.getBoundingClientRect();
  let lowest = 0;
  if (!hudBox.classList.contains('hidden')) {
    const h = hudBox.getBoundingClientRect();
    if (mine.left < h.right + GAP) lowest = h.bottom;
  }
  if (!playersBox.classList.contains('hidden')) {
    const b = playersBox.getBoundingClientRect();
    if (mine.left < b.right + GAP && mine.right > b.left - GAP) lowest = Math.max(lowest, b.bottom);
  }
  if (lowest) pathText.style.top = `${lowest + GAP}px`;
  const below = pathText.classList.contains('hidden') ? GAP : pathText.getBoundingClientRect().bottom + GAP;
  startScreen.style.paddingTop = `${below}px`;
}
window.addEventListener('resize', placeTracker);

// The pause screen's race clock (the goal is in the HUD). The clock never
// stops, so it keeps counting while the pause screen is open.
function showRaceTime() {
  raceStatus.textContent = `Time ${formatTime(elapsed(run, Date.now()))}`;
}
setInterval(() => {
  if (run && !run.finished && !startScreen.classList.contains('hidden')) showRaceTime();
}, 1000);

// "Back to race setup": in a race it asks first; leaving shows the setup
// with this race filled in. With no race (exploring, or an article that failed to load),
// nothing can be lost: go straight to an empty setup.
leaveRace.addEventListener('click', (e) => {
  e.stopPropagation();
  const prompt = leavePrompt(run);
  if (!prompt) {
    saver.leave();
    reloadKeepingSound(() => (location.href = location.pathname));
    return;
  }
  openLeaveBox(prompt, {
    onLeave: () => {
      // A night run: the reload must not step back into this race.
      if (run?.room) declineRace(sessionStorage, run.room);
      saver.leave();
      reloadKeepingSound(() => location.reload());
    },
  });
});

// "Give up": asks first, then ends the race where you stand and shows the
// results. On the host's PC the race server adds up to 3 shortest routes from
// here (waited for at most 5 s); otherwise the results show the race link's
// route from the start (screens.js shownRoutes). See give-up.js.
giveUpButton.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!giveUpShown(run, traveling)) return;
  openLeaveBox(giveUpPrompt(), {
    onLeave: async () => {
      const here = museum.title;
      giveUp(run, here, Date.now());
      reportRoom('giveup', { at: here, trips: run.trips.length });
      save();
      // While the routes are found: the race's buttons go, and a line says so.
      showPath();
      enterText.textContent = 'Finding shortest routes…';
      const found = await routesFromHere(here, run.race.goal, { findServer, fetch: (...a) => fetch(...a) });
      if (found) {
        run.gaveUp.routes = found.examples;
        run.gaveUp.trips = found.trips;
        save();
      }
      finishRace();
    },
  });
});

// Options: mouse speed, field of view, head bob and invert, remembered.
const options = createOptions(localStorage);
bindOptionsBox(document, options);
function applyOptions() {
  player.lookScale = lookScale(options.sensitivity);
  player.invertY = options.invert;
  player.headBob = options.headBob;
  camera.fov = options.fov;
  camera.updateProjectionMatrix();
}
options.onChange(applyOptions);
applyOptions();

// Sound: muted when the game opens (except after the game's own reloads,
// below); the volumes are remembered. See sound.js.
const soundSettings = createSoundSettings(localStorage, sessionStorage);
bindSoundBox(document, soundSettings);
const sound = createSound(soundSettings, { AudioContext: window.AudioContext, Audio, fetch: (url) => fetch(url), document });
bindClickSounds(document, sound.play);
player.onStep = () => sound.play('step');
reader.onOpen = () => sound.play('readerOpen');
reader.onClose = () => sound.play('readerClose');

// "New race" and "Leave race" reload the page. Sound that was on stays on,
// and the reload waits a moment so the button's click is heard.
function reloadKeepingSound(reload) {
  rememberSoundOn(sessionStorage, soundSettings);
  setTimeout(reload, 150);
}

// --- Building a museum and traveling --------------------------------------

// Replaces the current museum with one for `article`.
function enterMuseum(article, backTo, arriveAtDoor) {
  // The back door shows the sentence you came in by: it was saved in the
  // trail when you took that door. The link to highlight is the door you
  // took ("Ti plant"), which can differ from this article's title after a
  // redirect ("Cordyline fruticosa").
  const backBlock = backTo ? path.at(-2)?.doorBlock : undefined;
  const backLink = backTo ? path.at(-2)?.door : undefined;
  const next = buildMuseum(scene, article, { backTo, backBlock, backLink });
  museum?.dispose();
  museum = next;
  museum.onDoor = (door) => travel(door);
  scene.fog.far = museum.fogFar;
  // Past the fog, only things the fog doesn't apply to (portals, the views
  // through windows) can be seen, so nothing is drawn past their range.
  camera.far = museum.viewFar;
  camera.updateProjectionMatrix();
  player.colliders = museum.colliders;
  reader.pickables = museum.pickables;

  const spot = (arriveAtDoor && museum.spotBeforeDoor(arriveAtDoor)) || museum.spawn;
  player.setPosition(spot.x, spot.z, spot.yaw);
  // Settle which wing and section you're in now, so a save made before the
  // next frame (the one right after a door) records the right section.
  museum.update({ x: spot.x, z: spot.z }, undefined);

  statusText.classList.add('hidden'); // the HUD names the article now
  sourceLink.href = `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`;
  document.title = `${article.title} · Wiki Museum`;
  // In a race the address bar keeps the race link (so a refresh finds it);
  // otherwise it shows the article, so a refresh reloads it.
  const query = run ? makeRaceLink(run.race, '') : `?${new URLSearchParams({ article: article.title })}`;
  history.replaceState(null, '', query);
  showPath();
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let traveling = false;

// Walks through `door`: fades out, loads the article, fades back in.
async function travel(door) {
  if (traveling) return;
  traveling = true;
  player.frozen = true;
  reader.close();
  if (door.portal) {
    await returnToRotunda();
    return;
  }
  transitionKicker.textContent = door.back ? 'Returning to' : 'Entering';
  transitionTitle.textContent = door.title;
  transition.classList.add('show');
  sound.play('door');
  const started = performance.now();

  try {
    const [article] = await Promise.all([getArticle(door.title), wait(FADE_MS)]);
    if (door.back) {
      path.pop();
      const previous = path.at(-1);
      enterMuseum(article, path.at(-2)?.title, previous.door);
    } else {
      path.at(-1).door = door.title;
      path.at(-1).doorBlock = door.block ?? undefined;
      path.push({ title: article.title, door: null });
      enterMuseum(article, path.at(-2).title);
    }
    transitionTitle.textContent = article.title;
    if (run && !run.finished) {
      recordTrip(run, article.title, door.back);
      reportRoom('enter', { title: article.title, trips: run.trips.length });
      // The real title (after redirects): a door to "Octopi" reaches "Octopus".
      if (isGoal(run, article.title)) {
        // The chime plays here, not in finishRace(), which also runs when a
        // refresh brings the win screen back.
        sound.play('finish');
        reportRoom('finish', { trips: run.trips.length });
        finishRace();
      }
      showPath();
    }
    // Bonus goals (exploring after a race night race). The goal is cleared
    // first, so entering it again can't count twice.
    if (nightExplorer() && bonus) {
      const mine = bonus;
      if (isBonusGoal(mine.goal, door.title, article.title)) {
        mine.goal = null;
        sound.play('finish');
        mine.count++;
        nightRace.client.report('bonus', { count: mine.count });
        pickFrom(article).then((next) => {
          if (bonus !== mine) return;
          showNotice(BONUS_TEXT.reached(next));
          placeNotices();
        });
      } else if (!mine.goal && !mine.picking) {
        pickFrom(article); // the last pick found nothing: try from here
      }
    }
    // Saved right away (the fade is still running): a refresh just after a
    // door keeps the new article and the trip.
    save(true);
  } catch (err) {
    console.error(err);
    transitionKicker.textContent = "Couldn't open this door";
    transitionTitle.textContent = err.message;
    await wait(2000);
    // Step back out of the doorway.
    player.setPosition(player.x + door.nx * 1.2, player.z + door.nz * 1.2, player.yaw);
  }

  await wait(Math.max(0, MIN_TRANSITION_MS - (performance.now() - started)));
  transition.classList.remove('show');
  player.frozen = false;
  traveling = false;
  // Paused on the way (Esc during the fade): bring Give up back.
  if (!startScreen.classList.contains('hidden')) showPath();
}

// A portal: a short fade, and you're in the rotunda, in front of the wing
// you left. Same article, so nothing loads and the path doesn't change.
async function returnToRotunda() {
  transitionKicker.textContent = 'Returning to';
  transitionTitle.textContent = 'Rotunda';
  transition.classList.add('show');
  sound.play('door');
  await wait(FADE_MS);
  const spot = museum.rotundaSpot();
  player.setPosition(spot.x, spot.z, spot.yaw);
  await wait(FADE_MS);
  transition.classList.remove('show');
  player.frozen = false;
  traveling = false;
  // Paused on the way (Esc during the fade): bring Give up back.
  if (!startScreen.classList.contains('hidden')) showPath();
}

async function start(title) {
  statusText.textContent = `Loading "${title}"…`;
  statusText.classList.remove('hidden');
  try {
    const article = await getArticle(title);
    path.push({ title: article.title, door: null });
    enterMuseum(article, null);
    reportRoom('enter', { title: article.title, trips: 0 });
    enterText.classList.remove('hidden');
    save();
  } catch (err) {
    statusText.textContent = `Couldn't load "${title}": ${err.message}`;
    statusText.classList.remove('hidden');
    console.error(err);
  }
}

// --- Races -----------------------------------------------------------------

// startedAt: on a race night, the local time the shared race clock started
// (beginTimer keeps it when you step in).
function startRace(race, startedAt = null) {
  hideSetup();
  run = newRun(race);
  if (startedAt !== null) run.startedAt = startedAt;
  // If the goal was renamed since the link map was built, its new name counts.
  const thisRun = run;
  currentTitle(race.goal).then((title) => {
    if (title !== race.goal) thisRun.goalNow = title;
  });
  if (nightRace && !nightRace.run) nightRace.run = run;
  start(race.start);
}

function finishRace() {
  run.finished ??= Date.now();
  document.exitPointerLock?.();
  // Gave up: "Better luck next time" where the goal's name goes, the goal on
  // a small line under it.
  const gaveUp = Boolean(run.gaveUp);
  winScreen.querySelector('.win-kicker').classList.toggle('hidden', gaveUp);
  winScreen.querySelector('.win-title').textContent = gaveUp ? 'Better luck next time' : run.race.goal;
  const goalLine = winScreen.querySelector('.win-goal-line');
  goalLine.textContent = gaveUp ? `Goal: ${run.race.goal}` : '';
  goalLine.classList.toggle('hidden', !gaveUp);
  // A race night: everyone's results under yours, and friends go back to
  // the waiting room (the same reload as New race).
  const night = nightRace && run === nightRace.run;
  if (night && nightRace.snapshot) showResults(resultRows(nightRace.snapshot, nightRace.meId));
  else hideResults();
  hideResults(pauseResults); // shown only while exploring after the race
  newRaceButton.textContent = night && nightRace.friend ? 'Back to the waiting room' : 'New race';
  winScreen.querySelector('.win-time').textContent = formatTime(elapsed(run, run.finished));
  winScreen.querySelector('.win-trip-count').textContent = String(run.trips.length);
  const shown = shownRoutes(run);
  const shortestCount = winScreen.querySelector('.win-shortest-count');
  shortestCount.textContent = shown.line;
  shortestCount.classList.toggle('hidden', !shown.line);
  fillSteps(winScreen.querySelector('.win-route'), raceSteps());
  // One list per shortest route (up to 3 after giving up).
  const block = winScreen.querySelector('.win-shortest');
  block.classList.toggle('hidden', shown.routes.length === 0);
  block.querySelector('.path-heading').textContent = shown.heading;
  const lists = [...block.querySelectorAll('.win-best')];
  for (const extra of lists.slice(1)) extra.remove();
  shown.routes.forEach((route, i) => {
    const list = i === 0 ? lists[0] : block.appendChild(lists[0].cloneNode(false));
    fillSteps(list, route.map((title) => ({ title, back: false })));
  });
  winScreen.classList.remove('hidden');
  startScreen.classList.add('hidden');
  sound.setInMuseum(false);
}

// New race: back to the setup, with this race filled in (a friend on a race
// night: back to the waiting room).
const newRaceButton = document.getElementById('new-race');
newRaceButton.addEventListener('click', () => {
  saver.leave();
  reloadKeepingSound(() => location.reload());
});

// Keep exploring: the race is over; wander the goal museum. After a race
// night race: bonus goals, and the results on the pause screen.
document.getElementById('keep-exploring').addEventListener('click', () => {
  const night = Boolean(nightRace?.run?.finished);
  run = null;
  winScreen.classList.add('hidden');
  history.replaceState(null, '', `?${new URLSearchParams({ article: museum.title })}`);
  save();
  startScreen.classList.remove('hidden'); // shown first: showPath measures it
  if (night) {
    bonus = { goal: null, count: 0, picking: false, toldDone: false };
    if (nightRace.snapshot) showResults(resultRows(nightRace.snapshot, nightRace.meId), pauseResults);
    pickFrom(getArticle(museum.title));
    // You were the last one: told right away.
    if (everyoneDone(nightRace.snapshot)) {
      bonus.toldDone = true;
      showNotice(BONUS_TEXT.everyoneDone);
    }
  }
  showPath(); // also places the notices
});

// --- Surviving a refresh ---------------------------------------------------
// Your race and your spot are saved about once a second (and when the page
// unloads), in this tab only. A refresh puts you back where you were.

// A wing's rooms only switch on when you walk in through its corridor. To
// put you back inside one after a refresh, the save also notes the doors
// nearest to you: finding one of them switches its wing on.
const doorPos = new THREE.Vector3();
function nearestDoors(count = 3) {
  if (!museum.section) return [];
  const found = [];
  for (const p of museum.pickables) {
    const info = p.userData.read;
    if (info?.kind !== 'door' || info.back) continue;
    p.getWorldPosition(doorPos);
    found.push({ title: info.title, d: Math.hypot(doorPos.x - player.x, doorPos.z - player.z) });
  }
  return found.sort((a, b) => a.d - b.d).slice(0, count).map((f) => f.title);
}

// force: save even mid-travel (only once the new museum is in place).
// Once the player leaves a race, the saver stops saving (see saver.js).
const saver = createSaver(sessionStorage, () => ({
  run,
  explore: !run,
  path,
  spot: {
    article: museum.title, x: player.x, z: player.z, yaw: player.yaw,
    section: museum.section, doors: nearestDoors(),
  },
}));
function save(force = false) {
  if (!museum || (traveling && !force)) return;
  saver.save();
}
setInterval(() => save(), 1000);
addEventListener('pagehide', () => save());

async function restore(saved) {
  const { spot } = saved;
  statusText.textContent = `Loading "${spot.article}"…`;
  statusText.classList.remove('hidden');
  try {
    const article = await getArticle(spot.article);
    path.push(...saved.path);
    enterMuseum(article, path.at(-2)?.title);
    // Back on your spot, unless the article changed and it's now in a wall,
    // in another wing, or cut off from the doors you were near (a wing got
    // shorter): then the rotunda. (The rotunda itself, section null, is
    // always there, so it needs no door.)
    let nearDoor = null;
    for (const title of spot.doors ?? []) {
      const door = museum.spotBeforeDoor(title);
      if (!door) continue;
      museum.update({ x: spot.x, z: spot.z }, undefined);
      if (museum.section === spot.section && lineIsClear(museum.colliders, spot.x, spot.z, door.x, door.z)) {
        nearDoor = door;
        break;
      }
    }
    museum.update({ x: spot.x, z: spot.z }, undefined);
    if ((spot.section == null || nearDoor) && spotIsClear(museum.colliders, spot.x, spot.z) && museum.section === spot.section) {
      player.setPosition(spot.x, spot.z, spot.yaw);
    } else {
      museum.update({ x: museum.spawn.x, z: museum.spawn.z }, undefined);
    }
    enterText.classList.remove('hidden');
    if (run?.finished) finishRace();
  } catch (err) {
    statusText.textContent = `Couldn't load "${spot.article}": ${err.message}`;
    statusText.classList.remove('hidden');
    leaveRace.classList.remove('hidden'); // a way out: back to the setup
    console.error(err);
  }
}

// --- Rendering -------------------------------------------------------------

function resize() {
  const aspect = window.innerWidth / window.innerHeight;
  const width = Math.round(INTERNAL_HEIGHT * aspect);
  // "false" = only change the drawing size, not the on-screen size.
  renderer.setSize(width, INTERNAL_HEIGHT, false);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  // Snap vertices to the screen's pixel grid (subtle PS1 wobble).
  ps1Uniforms.uSnap.value.set(width / 2, INTERNAL_HEIGHT / 2);
}
window.addEventListener('resize', resize);
resize();

// The HUD in the top-left corner: the article, and the section you're in.
const hudArticle = document.querySelector('.hud-article');
const hudSection = document.querySelector('.hud-section');
const hud = document.getElementById('hud');
const hudGoal = document.querySelector('.hud-goal');
function updateHud() {
  hud.classList.toggle('hidden', !museum);
  const article = museum?.title ?? '';
  const section = museum?.section ?? 'Rotunda';
  let goal = run && !run.finished ? `Goal: ${run.race.goal}` : '';
  if (!run && bonus && nightExplorer()) {
    goal = bonus.goal ? BONUS_TEXT.hud(bonus.goal) : bonus.picking ? BONUS_TEXT.picking : '';
  }
  const changed = hudArticle.textContent !== article || hudSection.textContent !== section
    || hudGoal.textContent !== goal;
  if (hudArticle.textContent !== article) hudArticle.textContent = article;
  if (hudSection.textContent !== section) hudSection.textContent = section;
  if (hudGoal.textContent !== goal) hudGoal.textContent = goal;
  hudGoal.classList.toggle('hidden', !goal);
  // The HUD's size decides where the pause screen's route tracker goes
  // (after a refresh, the HUD fills in only after the tracker was placed).
  // The players' corner shows with the HUD, and only when it has rows (or
  // the lost-connection line).
  playersBox.classList.toggle('hidden', hud.classList.contains('hidden') || (!trackerHasRows && !trackerNoteOn));
  const shown = !hud.classList.contains('hidden') + (playersBox.classList.contains('hidden') ? 0 : 2);
  if ((changed || shown !== hudWasShown) && !startScreen.classList.contains('hidden')) placeTracker();
  hudWasShown = shown;
}
let hudWasShown = 0;
let trackerHasRows = false;
let trackerNoteOn = false; // the lost-connection (or removed) line is up
function setTrackerNote(text) {
  trackerNote(text);
  trackerNoteOn = text !== null;
}

function step(dt) {
  player.update(dt);
  sea.position.copy(camera.position);
  museum?.update(camera.position, traveling ? undefined : player.yaw);
  reader.update();
  updateHud();
}

const clock = new THREE.Clock();
function frame() {
  // Cap the time step so a lag spike can't cause a huge jump.
  step(Math.min(clock.getDelta(), 0.1));
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// While developing, expose things to the browser console for testing.
if (import.meta.env.DEV) {
  window.player = player;
  window.getMuseum = () => museum;
  window.debug = { renderer, scene, camera, reader, path, travel, player, soundSettings, sound, getRun: () => run, getMuseum: () => museum };
  // Runs n frames immediately (for tests where the page isn't on screen).
  window.debug.step = (n = 1, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) step(dt);
    renderer.render(scene, camera);
  };
}

// --- Race nights -----------------------------------------------------------
// The room logic is in room-night.js; this only wires it to the page.

// The start museum loads during the countdown; the race clock is the room's.
// Each page passes its own client, so a race knows where to report. watch()
// hands the client's snapshots to the night, keeping the newest for the
// results. A run started here notes its race (run.room = the room's
// startsAt), so a refresh can tell it from another race.
function nightHooks(client, { friend = false } = {}) {
  let latest = null;
  const bind = (r) => {
    nightRace = { client, meId: client.me()?.id, run: r, friend, snapshot: latest };
  };
  const begin = (race, startedAt, startsAt) => {
    clearDeclined(sessionStorage);
    bind(null);
    startRace(race, startedAt);
    run.room = startsAt;
  };
  const hooks = {
    onCountdown: (race) => { getArticle(race.start).catch(() => {}); },
    onRace: begin,
    // A page opened while its race runs (a refresh, or the invite link
    // opened again): the saved run if it is this race's, else a fresh start
    // for anyone still counted in it.
    // Not the race this tab just left through "Back to race setup".
    onResume: (race, startedAt, startsAt, me) => {
      if (declinedRace(sessionStorage, startsAt)) return false;
      if (nightSaved?.run.room === startsAt) {
        clearDeclined(sessionStorage);
        hideSetup();
        run = nightSaved.run;
        bind(run);
        const thisRun = run;
        restore(nightSaved).then(() => {
          if (museum && run === thisRun && !run.finished) {
            reportRoom('enter', { title: museum.title, trips: run.trips.length });
          }
        });
        return true;
      }
      if (me.status === 'racing' || me.status === 'left') {
        begin(race, startedAt, startsAt);
        return true;
      }
      return false;
    },
    // The host started the next race: into its countdown, through a reload
    // to the bare path (Keep exploring may have put ?article= in the URL).
    onNextRace: () => {
      saver.leave();
      reloadKeepingSound(() => { location.href = location.pathname; });
    },
    // Snapshots keep coming after you finish: the corner, the notices and
    // the results stay live.
    onRaceSnapshot: (snapshot, prev) => {
      const meId = client.me()?.id;
      if (nightRace?.client === client) {
        nightRace.snapshot = snapshot;
        if (run && run === nightRace.run && run.finished && !winScreen.classList.contains('hidden')) {
          showResults(resultRows(snapshot, nightRace.meId));
        }
        if (nightExplorer()) {
          showResults(resultRows(snapshot, nightRace.meId), pauseResults);
          // Told once, as a notice: the results never pop up on their own.
          if (bonus && !bonus.toldDone && everyoneDone(snapshot)) {
            bonus.toldDone = true;
            showNotice(BONUS_TEXT.everyoneDone);
            placeNotices();
          }
        }
      }
      const rows = trackerRows(snapshot, meId);
      trackerHasRows = rows.length > 0;
      showTracker(rows);
      for (const text of newNotices(prev, snapshot, meId)) { showNotice(text); placeNotices(); }
    },
    // Said in the corner and, as the corner is hidden on the win screen,
    // at the top of the results too.
    onRaceStatus: (s) => {
      if (s === 'lost') { setTrackerNote(roomView.ROOM_TEXT.lost); resultsNote(roomView.ROOM_TEXT.lost); }
      else if (s === 'ok') { setTrackerNote(null); resultsNote(null); }
      else if (s === 'removed') {
        setTrackerNote(roomView.ROOM_TEXT.removed);
        resultsNote(roomView.ROOM_TEXT.removed);
        nightRace = null; // nothing more is reported
        hideResults(pauseResults);
        bonus = null; // bonus play ends with the night
      }
    },
  };
  const watch = (night) => client.onSnapshot((snapshot) => {
    if (snapshot) latest = snapshot;
    night.handle(snapshot);
  });
  return { hooks, watch };
}
const JOIN_NOTES = {
  full: roomView.ROOM_TEXT.full,
  busy: roomView.ROOM_TEXT.busy,
  'bad name': roomView.ROOM_TEXT.badName,
  lost: roomView.ROOM_TEXT.lost,
};

// Typing a name in the waiting room mustn't reach the game's keys.
const waitingBox = document.getElementById('waiting');
waitingBox.addEventListener('click', (e) => e.stopPropagation());
waitingBox.addEventListener('keydown', (e) => e.stopPropagation());

// A friend, through the invite link: the waiting room instead of the setup.
function friendNight() {
  history.replaceState(null, '', location.pathname);
  const client = createRoomClient({ fetch: (...a) => fetch(...a), storage: localStorage });
  let asking = false; // the join form is up (its note says why)
  let renaming = false; // between leave and join: the old token's 403 is expected
  const askName = (note = '', name = client.savedName()) => {
    asking = true;
    roomView.showJoin({ name, note, onJoin });
  };
  const failed = (r, name) => askName(JOIN_NOTES[r.error] ?? roomView.ROOM_TEXT.lost, name);
  const joined = (name) => {
    asking = false;
    friendRoom.name = name;
    roomView.showRoomMessage(null);
    night.redraw();
  };
  async function onJoin(name) {
    const r = await client.join(name);
    if (r.error) failed(r, name);
    else joined(name);
  }
  async function onRename(name) {
    renaming = true;
    const me = client.me();
    if (me) await client.send('leave', { token: me.token });
    const r = await client.join(name);
    renaming = false;
    if (r.error) failed(r, name);
    else joined(name);
  }
  const friendRoom = { name: client.savedName(), onRename };
  const onUnknown = () => { if (!renaming && !asking) askName(roomView.ROOM_TEXT.restarted); };
  const { hooks, watch } = nightHooks(client, { friend: true });
  const night = createRoomNight({ client, view: roomView, friendRoom, onUnknown, ...hooks });
  watch(night);
  client.onStatus(night.status); // shown only while not racing (room-night.js)
  if (!client.connect()) askName();
}

// The host, on this PC: the usual setup, with the room box in it.
function hostNight(room, info, daily) {
  const client = createRoomClient({ fetch: (...a) => fetch(...a), storage: localStorage, host: true });
  const hostRoom = {
    invite: room.invite,
    onRemove: (id) => client.send('remove', { id }),
    onRename: (name) => client.join(name),
  };
  const { hooks, watch } = nightHooks(client);
  const night = createRoomNight({ client, view: roomView, hostRoom, ...hooks });
  watch(night);
  // While racing: the corner's lost-connection line. (Not while setting up:
  // night.status would open the friends' waiting room over the setup.)
  client.onStatus((s) => { if (night.racing()) night.status(s); });
  showSetup({
    race: linkRace,
    info,
    daily,
    onStart: () => client.send('start', {}),
    // false when the room refused the pair: setup.js keeps Start off then.
    room: { onPick: async (r) => (await client.send('publish', { race: roomRace(r) })).status === 200 },
  });
  client.join(client.savedName() || 'Host');

  // The tunnel's link can take a while: ask again every 3 s until it's there.
  const askInvite = async () => {
    const r = await findRoom((...a) => fetch(...a));
    if (r?.invite) { hostRoom.invite = r.invite; night.redraw(); } else setTimeout(askInvite, 3000);
  };
  if (!hostRoom.invite) setTimeout(askInvite, 3000);

  const copyInvite = document.getElementById('copy-invite');
  copyInvite.addEventListener('click', async () => {
    if (!hostRoom.invite) return;
    try {
      await navigator.clipboard.writeText(hostRoom.invite);
    } catch {
      return; // the clipboard can be blocked; the link is on screen to copy by hand
    }
    copyInvite.textContent = 'Copied!';
    setTimeout(() => { copyInvite.textContent = 'Copy invite link'; }, 1500);
  });
}

// --- What to do on opening the page ----------------------------------------

const params = new URLSearchParams(location.search);
const linkRace = readRaceLink(params);
const exploreTitle = params.get('article');
const saved = loadState(sessionStorage);
const savedRaceIsLinks = Boolean(linkRace && saved?.run
  && saved.run.race.start === linkRace.start && saved.run.race.goal === linkRace.goal);
// A race night's run (run.room) waits for the room check: with a room, the
// night steps back into it (onResume); with none, it restores as solo.
const nightSaved = saved?.run?.room != null ? saved : null;

if (savedRaceIsLinks && !nightSaved) {
  // A race in progress (the page was refreshed): carry on.
  run = saved.run;
  restore(saved);
} else if (exploreTitle) {
  if (saved?.explore && saved.spot?.article === exploreTitle) restore(saved);
  else start(exploreTitle);
} else {
  // The race setup.
  statusText.classList.add('hidden');
  // The race server (host's PC only), today's race and a race night's room, asked at once.
  Promise.all([findServer(), loadDaily((...a) => fetch(...a)), findRoom((...a) => fetch(...a))])
    .then(([info, file, room]) => {
      const daily = todaysRace(file, new Date());
      if (room && !room.host) friendNight();
      else if (room) hostNight(room, info, daily);
      else if (nightSaved && savedRaceIsLinks) {
        run = saved.run;
        restore(saved);
      } else showSetup({ race: linkRace, info, daily, onStart: startRace });
      if (linkRace && !info && !run) statusText.classList.add('hidden');
    });
}

// For a quick look at the stats line from the console.
if (import.meta.env.DEV) window.debug.statsLine = statsLine;

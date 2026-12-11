// A race night on the player's page: draws the waiting room (or the host's
// room box) for each snapshot, turns a new Start into a 3-2-1 countdown on
// the server's clock, then the race; steps back into a race already running
// when the page asks to; and, while racing, hands snapshots and statuses to
// the race. The room, the view and the clock are passed in, so the tests
// drive it without a browser.
import { raceFromRoom } from './room-client.js';
import { ROOM_TEXT } from './room-view.js';

export function createRoomNight({
  client, view, hostRoom = null, friendRoom = null, now = Date.now,
  later = (fn, ms) => setTimeout(fn, ms), cancel = clearTimeout, onCountdown, onRace, onRaceSnapshot = () => {}, onUnknown = () => {},
  onResume = () => false, onNextRace = () => {}, onRaceStatus = () => {},
}) {
  let last = null; // the newest snapshot
  let acted = null; // the last startsAt this page counted down, resumed or was refused
  let timer = null;
  let raceLast = null; // the newest snapshot seen during the race
  let racing = false; // racing locally: snapshots go to onRaceSnapshot
  let raceStartsAt = null; // the startsAt of the race this page is in
  let first = true; // no snapshot seen yet
  let done = false; // onNextRace fired: everything after is ignored

  function draw() {
    if (!last || racing) return;
    const meId = client.me()?.id;
    if (hostRoom) view.showHostRoom(last, meId, hostRoom);
    // racingHere: this page isn't racing (draw returns while it is), so a
    // rejoin mid-race reads "A race is on" even if the server counts me in it.
    else view.showWaiting(last, meId, { ...friendRoom, racingHere: racing });
  }

  function stopTimer() {
    if (timer !== null) cancel(timer);
    timer = null;
  }

  function countDown(startsAt, race) {
    stopTimer();
    onCountdown(race);
    const tick = () => {
      timer = null;
      if (racing) return;
      const left = startsAt - (now() + client.offset());
      if (left > 0) {
        view.showCountdown(Math.ceil(left / 1000));
        timer = later(tick, left % 1000 || 1000);
        return;
      }
      view.showCountdown(null);
      view.hideRoom();
      racing = true;
      raceStartsAt = startsAt;
      onRace(race, startsAt - client.offset(), startsAt);
    };
    tick();
  }

  return {
    handle(snapshot) {
      if (!snapshot || done) return;
      const startsAt = snapshot.startsAt ?? null;
      if (racing) {
        if (startsAt !== null && startsAt !== raceStartsAt) {
          done = true; // the host started the next race
          onNextRace();
          return;
        }
        // The first one's prev is the newest snapshot from before the race.
        const prev = raceLast ?? last;
        raceLast = snapshot;
        onRaceSnapshot(snapshot, prev);
        return;
      }
      last = snapshot;
      const wasFirst = first;
      first = false;
      const meId = client.me()?.id;
      const me = snapshot.players.find((p) => p.id === meId);
      if (!me?.inRace || !snapshot.race || startsAt === null || startsAt === acted) {
        draw();
        return;
      }
      acted = startsAt;
      const race = raceFromRoom(snapshot.race);
      // Only a race already running when this page opened is stepped back
      // into; a Start that reaches a waiting page late counts in at once.
      if (!wasFirst || startsAt > now() + client.offset()) {
        draw();
        countDown(startsAt, race);
        return;
      }
      if (onResume(race, startsAt - client.offset(), startsAt, me)) {
        stopTimer();
        view.showCountdown(null);
        view.hideRoom();
        racing = true;
        raceStartsAt = startsAt;
        return;
      }
      draw();
    },
    redraw: draw,
    racing: () => racing,
    // The room client's status. While racing locally the page belongs to the
    // race, so statuses go to it as they are.
    status(s) {
      if (racing) {
        onRaceStatus(s);
        return;
      }
      if (s === 'lost') view.showRoomMessage(ROOM_TEXT.lost);
      else if (s === 'ok') view.showRoomMessage(null);
      else if (s === 'removed') view.showRoomMessage(ROOM_TEXT.removed, { hideJoin: true });
      else if (s === 'unknown') onUnknown();
    },
  };
}

// "Back to race setup" → Leave mid-race reloads the page, and its first
// snapshot still counts me in the race. The race left is noted (its
// startsAt, in this tab's sessionStorage) so the reload doesn't step back
// in; a later race has a different startsAt. Storage errors count as
// nothing noted.
const DECLINED = 'wm-room-declined';

export function declineRace(storage, startsAt) {
  try { storage.setItem(DECLINED, String(startsAt)); } catch { /* not noted */ }
}

export function declinedRace(storage, startsAt) {
  if (startsAt === null || startsAt === undefined) return false;
  try { return storage.getItem(DECLINED) === String(startsAt); } catch { return false; }
}

export function clearDeclined(storage) {
  try { storage.removeItem(DECLINED); } catch { /* nothing to clear */ }
}

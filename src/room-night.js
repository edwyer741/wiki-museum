// A race night on the player's page: draws the waiting room (or the host's
// room box) for each snapshot, and turns a new Start into a 3-2-1 countdown
// on the server's clock, then the race. The room, the view and the clock are
// passed in, so the tests drive it without a browser.
import { raceFromRoom } from './room-client.js';
import { ROOM_TEXT } from './room-view.js';

export function createRoomNight({
  client, view, hostRoom = null, friendRoom = null, now = Date.now,
  later = (fn, ms) => setTimeout(fn, ms), cancel = clearTimeout, onCountdown, onRace, onRaceSnapshot = () => {}, onUnknown = () => {},
}) {
  let last = null; // the newest snapshot
  let seenStart; // undefined until the first snapshot
  let timer = null;
  let raceLast = null; // the newest snapshot seen during the race
  let racing = false; // racing locally: snapshots go to onRaceSnapshot

  function draw() {
    if (!last || racing) return;
    const meId = client.me()?.id;
    if (hostRoom) view.showHostRoom(last, meId, hostRoom);
    // racingHere: this page isn't racing (draw returns while it is), so a
    // rejoin mid-race reads "A race is on" even if the server counts me in it.
    else view.showWaiting(last, meId, { ...friendRoom, racingHere: racing });
  }

  function countDown(startsAt, race) {
    if (timer !== null) cancel(timer);
    timer = null;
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
      onRace(race, startsAt - client.offset());
    };
    tick();
  }

  return {
    handle(snapshot) {
      if (!snapshot) return;
      if (racing) {
        // The first one's prev is the newest snapshot from before the race.
        const prev = raceLast ?? last;
        raceLast = snapshot;
        onRaceSnapshot(snapshot, prev);
        return;
      }
      last = snapshot;
      const startsAt = snapshot.startsAt ?? null;
      if (seenStart === undefined) {
        seenStart = startsAt; // whatever started before we arrived isn't ours
        draw();
        return;
      }
      draw();
      if (startsAt === null || startsAt === seenStart) return;
      const meId = client.me()?.id;
      const me = snapshot.players.find((p) => p.id === meId);
      if (!me || !me.inRace || !snapshot.race) return;
      seenStart = startsAt;
      countDown(startsAt, raceFromRoom(snapshot.race));
    },
    redraw: draw,
    racing: () => racing,
    // The room client's status. While racing locally the page belongs to the
    // race: statuses aren't shown (a mid-race notice is Part 4).
    status(s) {
      if (racing) return;
      if (s === 'lost') view.showRoomMessage(ROOM_TEXT.lost);
      else if (s === 'ok') view.showRoomMessage(null);
      else if (s === 'removed') view.showRoomMessage(ROOM_TEXT.removed, { hideJoin: true });
      else if (s === 'unknown') onUnknown();
    },
  };
}

// Wording for the pause screen.

export function tripsText(n) {
  return `${n} ${n === 1 ? 'trip' : 'trips'}`;
}

// " · 2 bonus" after a done player's trips; nothing when they have none.
export function bonusText(n) {
  return n > 0 ? ` · ${n} bonus` : '';
}

const racing = (run) => Boolean(run && !run.finished);

// The route tracker's heading: in a race, with the trip count (every door,
// back doors included). Outside a race the list is the way back, not a
// history, so it has no count.
export function routeHeading(run) {
  return racing(run) ? `Your route · ${tripsText(run.trips.length)}` : 'Your path';
}

// RESUME once you've stepped into the race (its clock has started).
export function enterLabel(run) {
  return racing(run) && run.startedAt != null ? 'CLICK TO RESUME' : 'CLICK TO ENTER';
}

// What "Back to race setup" asks first. null: no race, nothing to lose.
export function leavePrompt(run) {
  if (!run) return null;
  return {
    title: 'Leave this race?',
    line: run.startedAt == null ? "You haven't started yet." : 'Your time and route will be lost.',
  };
}

// "Give up" shows once you've stepped into the race (before that, Back to race
// setup loses nothing), and never while walking through a door (you'd give up
// in the article you're leaving).
export function giveUpShown(run, traveling) {
  return racing(run) && run.startedAt != null && !traveling;
}

// What "Give up" asks first.
export function giveUpPrompt() {
  return { title: 'Give up?', line: "The race ends here, and you'll see your results.", confirm: 'Give up' };
}

// The results screen's shortest routes. After giving up: the ones from where
// you stopped, if the race server found them; otherwise the race link's
// route, labeled as starting from the start, so it's never mistaken for one
// from where you stopped.
export function shownRoutes(run) {
  const { race, gaveUp } = run;
  const fromStart = race.route?.length >= 2 ? [race.route] : [];
  if (!gaveUp) {
    return {
      heading: 'One shortest route',
      line: race.trips != null ? `Shortest possible: ${tripsText(race.trips)}` : '',
      routes: fromStart,
    };
  }
  if (gaveUp.routes?.length) {
    return {
      heading: `${gaveUp.routes.length === 1 ? 'Shortest route' : 'Shortest routes'} from ${gaveUp.at}`,
      line: `Shortest possible from here: ${tripsText(gaveUp.trips)}`,
      routes: gaveUp.routes,
    };
  }
  return {
    heading: `One shortest route, from the start (${race.start})`,
    line: race.trips != null ? `Shortest possible from the start: ${tripsText(race.trips)}` : '',
    routes: fromStart,
  };
}

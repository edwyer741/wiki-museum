// Wording for the pause screen.

export function tripsText(n) {
  return `${n} ${n === 1 ? 'trip' : 'trips'}`;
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

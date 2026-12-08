// After giving up: ask the race server (on the host's PC) for up to 3 shortest
// routes from where you stopped. null when there's no server, no route, or no
// answer in time; the results then show the race link's route from the start
// (screens.js shownRoutes).

export const ROUTES_WAIT = 5000;

// One deadline covers both finding the server and its answer.
export async function routesFromHere(at, goal, { findServer, fetch, wait = ROUTES_WAIT }) {
  const ask = async () => {
    if (!(await findServer())) return null;
    const query = new URLSearchParams({ start: at, goal, examples: 3 });
    const res = await fetch(`./api/rate?${query}`, { cache: 'no-store' });
    return res.ok ? res.json() : null;
  };
  const late = new Promise((resolve) => setTimeout(() => resolve(null), wait));
  const answer = await Promise.race([ask().catch(() => null), late]);
  return answer?.connected && answer.examples?.length ? answer : null;
}

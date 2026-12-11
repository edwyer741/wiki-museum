// Bonus goals: after a race, pick a goal two doors from where the player stands.
// Pure logic, no DOM; main.js passes in getArticle.

export const BONUS_TEXT = {
  hud: (t) => `Bonus goal: ${t}`,
  picking: 'Bonus goal: …',
  reached: (next) => (next ? `Bonus goal reached! Next: ${next}` : 'Bonus goal reached!'),
  everyoneDone: "Everyone's finished. Press Esc for the results.",
};

// Every block link is a door in the museum.
export function doorTitles(article) {
  const seen = new Set();
  for (const section of article.sections || []) {
    for (const block of section.blocks || []) {
      for (const link of block.links || []) seen.add(link);
    }
  }
  return [...seen];
}

// A redirect can change the title, so match the door name or the loaded name.
export function isBonusGoal(goal, doorTitle, loadedTitle) {
  return goal != null && (goal === doorTitle || goal === loadedTitle);
}

// Fisher-Yates, driven by the injected random.
function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const pickOne = (list, random) => list[Math.floor(random() * list.length)];

// `avoid`: titles never to pick, such as the room behind your back door,
// which you can see from where you stand.
export async function pickBonusGoal(article, { getArticle, random = Math.random, tries = 3, avoid = [] }) {
  const aDoors = doorTitles(article);
  if (aDoors.length === 0) return null;
  const aSet = new Set(aDoors);
  const avoidSet = new Set(avoid);
  for (const doorName of shuffle(aDoors, random).slice(0, tries)) {
    let b;
    try {
      b = await getArticle(doorName);
    } catch {
      continue; // a door that fails to load just costs a try
    }
    const fresh = doorTitles(b).filter(
      (t) => t !== article.title && t !== doorName && t !== b.title && !aSet.has(t) && !avoidSet.has(t),
    );
    if (fresh.length) return pickOne(fresh, random);
  }
  const fallback = aDoors.filter((t) => !avoidSet.has(t));
  return fallback.length ? pickOne(fallback, random) : null;
}

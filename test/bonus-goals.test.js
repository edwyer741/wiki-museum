import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorTitles, pickBonusGoal, isBonusGoal, BONUS_TEXT } from '../src/bonus-goals.js';

const art = (title, links) => ({ title, sections: [{ blocks: [{ links }] }] });
const store = (...articles) => {
  const map = new Map(articles.map((a) => [a.title, a]));
  const calls = [];
  const getArticle = async (t) => {
    calls.push(t);
    if (!map.has(t)) throw new Error('missing ' + t);
    return map.get(t);
  };
  return { getArticle, calls };
};
const random = () => 0;

test('doorTitles: every block link once, in order', () => {
  const article = {
    title: 'A',
    sections: [
      { blocks: [{ links: ['B', 'C'] }, { links: [] }] },
      { blocks: [{ links: ['C', 'D', 'B'] }] },
    ],
  };
  assert.deepEqual(doorTitles(article), ['B', 'C', 'D']);
});

test("pick: two doors away, never A, A's own doors, or B", async () => {
  const { getArticle } = store(art('B', ['A', 'C', 'B', 'D']), art('C', ['A', 'B', 'C']));
  const a = art('A', ['B', 'C']);
  assert.equal(await pickBonusGoal(a, { getArticle, random }), 'D');
});

test('pick: a door with nothing new is skipped for the next door', async () => {
  const { getArticle } = store(art('B', ['A', 'C']), art('C', ['E']));
  assert.equal(await pickBonusGoal(art('A', ['B', 'C']), { getArticle, random }), 'E');
});

test('pick: a door that fails to load is skipped', async () => {
  const { getArticle } = store(art('C', ['F']));
  assert.equal(await pickBonusGoal(art('A', ['Missing', 'C']), { getArticle, random }), 'F');
});

test("pick: falls back to one of A's own doors after the tries run out", async () => {
  const { getArticle } = store(art('B', ['A']));
  assert.equal(await pickBonusGoal(art('A', ['B']), { getArticle, random }), 'B');
});

test('pick: an article with no doors gives null', async () => {
  const { getArticle } = store();
  assert.equal(await pickBonusGoal(art('A', []), { getArticle, random }), null);
});

test('pick: loads at most `tries` articles', async () => {
  const names = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'];
  const { getArticle, calls } = store(...names.map((n) => art(n, ['A'])));
  await pickBonusGoal(art('A', names), { getArticle, random });
  assert.equal(calls.length, 3);
});

test('pick: a redirected title counts as B (loaded title is excluded)', async () => {
  const { getArticle } = store({ ...art('Octopus', ['Octopus', 'Ink']), title: 'Octopus' });
  assert.equal(await pickBonusGoal(art('A', ['Octopi']), { getArticle: async () => (await getArticle('Octopus')), random }), 'Ink');
});

test('isBonusGoal: through a redirect or by name', () => {
  assert.equal(isBonusGoal('Octopi', 'Octopi', 'Octopus'), true);
  assert.equal(isBonusGoal('Octopus', 'Octopi', 'Octopus'), true);
  assert.equal(isBonusGoal('Squid', 'Octopi', 'Octopus'), false);
  assert.equal(isBonusGoal(null, 'Octopi', 'Octopus'), false);
});

test('copy', () => {
  assert.equal(BONUS_TEXT.hud('Squid'), 'Bonus goal: Squid');
  assert.equal(BONUS_TEXT.picking, 'Bonus goal: …');
  assert.equal(BONUS_TEXT.reached('Ink'), 'Bonus goal reached! Next: Ink');
  assert.equal(BONUS_TEXT.reached(null), 'Bonus goal reached!');
  assert.equal(BONUS_TEXT.everyoneDone, "Everyone's finished. Press Esc for the results.");
});

test('pick: a title in `avoid` is never picked two doors away', async () => {
  const { getArticle } = store(art('B', ['A', 'Back', 'D']));
  const a = art('A', ['B']);
  for (const r of [() => 0, () => 0.99]) {
    assert.equal(await pickBonusGoal(a, { getArticle, random: r, avoid: ['Back'] }), 'D');
  }
});

test('pick: a title in `avoid` is never the fallback (every door avoided gives null)', async () => {
  const { getArticle } = store(art('Back', ['A']));
  assert.equal(await pickBonusGoal(art('A', ['Back']), { getArticle, random, avoid: ['Back'] }), null);
});

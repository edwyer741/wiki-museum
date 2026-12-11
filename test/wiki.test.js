import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentTitle, needsBorrowing, borrowCandidates } from '../src/wiki.js';

test('current title follows a redirect', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ query: { redirects: [{ from: 'Octopi', to: 'Octopus' }], pages: [{ title: 'Octopus' }] } }) });
  assert.equal(await currentTitle('Octopi'), 'Octopus');
});
test('current title of a page that is not a redirect', async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ query: { pages: [{ title: 'Tea' }] } }) });
  assert.equal(await currentTitle('Tea'), 'Tea');
});
test('current title falls back to the title on any error', async () => {
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await currentTitle('Octopi'), 'Octopi');
});

// Small helpers for building articles in the borrowing tests.
const textBlock = (links = [], files = []) => ({ type: 'text', links, images: files.map((file) => ({ file })) });
const articleOf = (...sections) => ({ title: 'Main', sections: sections.map((blocks, i) => ({ title: `S${i}`, blocks })) });

test('needsBorrowing is true when there are no pictures', () => {
  assert.equal(needsBorrowing(articleOf([textBlock(), textBlock()])), true);
});
test('needsBorrowing is false when there are enough different pictures', () => {
  assert.equal(needsBorrowing(articleOf([textBlock([], ['File:a', 'File:b']), textBlock([], ['File:c'])])), false);
});
test('needsBorrowing counts the same picture only once', () => {
  assert.equal(needsBorrowing(articleOf([textBlock([], ['File:a']), textBlock([], ['File:a'])])), true);
});
test('needsBorrowing with a factor of 2 wants more pictures', () => {
  const article = articleOf([textBlock([], ['File:a', 'File:b']), textBlock([], ['File:c'])]);
  assert.equal(needsBorrowing(article, 2), true);
});
test('needsBorrowing does not count heading blocks', () => {
  const article = articleOf([{ type: 'heading', images: [] }, textBlock([], ['File:a'])]);
  assert.equal(needsBorrowing(article), false);
});

test('borrowCandidates removes duplicates and keeps reading order', () => {
  assert.deepEqual(borrowCandidates(articleOf([textBlock(['B', 'C']), textBlock(['C', 'D'])])), ['B', 'C', 'D']);
});
test('borrowCandidates skips the article itself', () => {
  assert.deepEqual(borrowCandidates(articleOf([textBlock(['Main', 'B'])])), ['B']);
});
test('borrowCandidates includes See also sections', () => {
  const article = articleOf([textBlock(['B'])], [textBlock(['C'])]);
  article.sections[1].seeAlso = true;
  assert.deepEqual(borrowCandidates(article), ['B', 'C']);
});
test('borrowCandidates over the limit takes turns between sections', () => {
  const links = (p) => Array.from({ length: 40 }, (_, i) => `${p}${i}`);
  const result = borrowCandidates(articleOf([textBlock(links('a'))], [textBlock(links('b'))], [textBlock(links('c'))]), 50);
  assert.equal(result.length, 50);
  assert.deepEqual(result.slice(0, 3), ['a0', 'b0', 'c0']);
  for (const p of ['a', 'b', 'c']) {
    const n = result.filter((t) => t.startsWith(p)).length;
    assert.ok(n === 16 || n === 17, `${p} gave ${n}`);
  }
});

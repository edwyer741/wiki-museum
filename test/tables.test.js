import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';

// src/wiki.js and src/tables.js expect a browser; give them the pieces they use.
globalThis.DOMParser = DOMParser;
globalThis.Node ??= { TEXT_NODE: 3, ELEMENT_NODE: 1 };
const { tableBlock } = await import('../src/tables.js');
const { linkTarget, parseArticle } = await import('../src/wiki.js');

const table = (inner) => new DOMParser()
  .parseFromString(`<html><body><table class="wikitable">${inner}</table></body></html>`, 'text/html')
  .querySelector('table');
const link = (title, text = title) => `<a href="/wiki/${title.replace(/ /g, '_')}">${text}</a>`;
const row = (...cells) => `<tr>${cells.join('')}</tr>`;
const td = (html) => `<td>${html}</td>`;
const th = (html) => `<th>${html}</th>`;
const medals = row(th('1'), td(link('Michael Phelps')), td(link('United States', 'USA')))
  + row(th('2'), td(link('Katie Ledecky')), td(link('United States', 'USA')));

test('one door per row, from the first link', () => {
  const block = tableBlock(table(medals), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Michael Phelps', 'Katie Ledecky']);
  assert.deepEqual(block.clusters, [['Michael Phelps', 'Katie Ledecky']]);
  assert.equal(block.type, 'text');
  assert.equal(block.table, true);
});

test('header rows give no door', () => {
  const block = tableBlock(table(row(th(link('Gold medal', 'Gold')), th('Name')) + row(td(link('Tea')))), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Tea']);
});

test('already seen: no door and no fallback', () => {
  const seen = new Set(['Michael Phelps']);
  const block = tableBlock(table(medals), seen, linkTarget);
  assert.deepEqual(block.links, ['Katie Ledecky']);
  assert.ok(seen.has('Katie Ledecky'));
});

test('red link first: no door for that row', () => {
  const red = '<a class="new" href="/w/index.php?title=Nobody&amp;action=edit&amp;redlink=1">Nobody</a>';
  const block = tableBlock(table(row(td(red), td(link('United States')))), new Set(), linkTarget);
  assert.deepEqual(block.links, []);
});

test('file links are skipped', () => {
  const block = tableBlock(table(row(td(`<a href="/wiki/File:Flag.svg"><img src="x.png"></a> ${link('Tea')}`))), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Tea']);
});

test('rowspan row starts at its own first link', () => {
  const html = row(`<td rowspan="2">${link('Michael Phelps')}</td>`, td(link('Swimming'))) + row(td(link('Diving')));
  const block = tableBlock(table(html), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Michael Phelps', 'Diving']);
});

test('nested tables ignored', () => {
  const inner = `<table><tr><td>${link('Inner')}</td></tr></table>`;
  const block = tableBlock(table(row(td(`${inner} ${link('Outer')}`))), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Outer']);
});

test('segments read row by row', () => {
  const block = tableBlock(table(medals), new Set(), linkTarget);
  const text = block.segments.map((s) => s.text).join('');
  assert.deepEqual(text.split('\n'), ['1 · Michael Phelps · USA', '2 · Katie Ledecky · USA']);
  assert.deepEqual(block.segments.filter((s) => s.link).map((s) => s.link), ['Michael Phelps', 'Katie Ledecky']);
});

test('caption', () => {
  assert.equal(tableBlock(table(`<caption>Most golds</caption>${medals}`), new Set(), linkTarget).caption, 'Most golds');
  assert.equal(tableBlock(table(medals), new Set(), linkTarget).caption, null);
});

test('nothing linkable still makes a block', () => {
  const block = tableBlock(table(row(td('just'), td('text'))), new Set(), linkTarget);
  assert.deepEqual(block.links, []);
  assert.deepEqual(block.clusters, []);
  assert.equal(block.text, 'just · text');
});

test('a table of only header rows gives no block (nothing to read but titles)', () => {
  assert.equal(tableBlock(table(row(th('A'), th('B'))), new Set(), linkTarget), null);
});

test('parseArticle keeps a wikitable as a table block', () => {
  const html = '<div class="mw-parser-output"><p>Intro <a href="/wiki/Tea">tea</a></p>'
    + `<div><table class="wikitable"><tr><td>${link('Michael Phelps', 'MP')}</td></tr></table></div>`
    + `<table class="clade"><tr><td>${link('Squid', 's')}</td></tr></table></div>`;
  const blocks = parseArticle('Main', html).sections[0].blocks;
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0].links, ['Tea']);
  assert.equal(blocks[1].table, true);
  assert.deepEqual(blocks[1].links, ['Michael Phelps']);
});

test('a flag picture that links its country is not the first link', () => {
  const flag = '<a href="/wiki/Japan" class="mw-file-description"><img src="flag.png"></a>';
  const block = tableBlock(table(row(td(`${flag} ${link('Tokyo')}`))), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Tokyo']);
});

test('column titles are kept as reading text, with no door', () => {
  const block = tableBlock(table(row(th('No.'), th('Athlete')) + row(th('1'), td(link('Michael Phelps')))), new Set(), linkTarget);
  assert.deepEqual(block.links, ['Michael Phelps']);
  assert.deepEqual(block.segments.map((s) => s.text).join('').split('\n'), ['No. · Athlete', '1 · Michael Phelps']);
});

test('line breaks inside a cell become spaces', () => {
  const block = tableBlock(table(row(td(`${link('Michael Phelps')}<br>(USA)`))), new Set(), linkTarget);
  assert.equal(block.text, 'Michael Phelps (USA)');
});

test('parseArticle skips episode tables (their rows come from templates the race map cannot read)', () => {
  const html = `<div class="mw-parser-output"><table class="wikitable plainrowheaders wikiepisodetable"><tr><td>${link('Pilot (Breaking Bad)', 'Pilot')}</td></tr></table></div>`;
  assert.deepEqual(parseArticle('Main', html).sections, []);
});

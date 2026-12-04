import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractLinks, normalizeTitle } from '../tools/linkmap/wikitext.js';

test('plain and piped links', () => assert.deepEqual(extractLinks('A [[tea|Tea leaves]] and [[Green_tea#History]].'), ['Tea', 'Green tea']));
test('inline template keeps links', () => assert.deepEqual(extractLinks('Born in {{nowrap|[[Paris]]}}.'), ['Paris']));
test('block templates dropped', () => assert.deepEqual(extractLinks('{{Infobox tea\n| origin = [[China]]\n}}\nText [[Japan]].\n{{Navbox|list1=[[Korea]]}}'), ['Japan']));
test('hatnotes become links', () => assert.deepEqual(extractLinks('== History ==\n{{Main|History of tea|Tea culture}}\nText.'), ['History of tea', 'Tea culture']));
test('refs, comments, files, tables, galleries dropped', () => assert.deepEqual(extractLinks('A<ref>[[Cite]]</ref><!-- [[X]] -->[[File:a.jpg|thumb|[[Cap]]]]\n{|\n| [[Cell]]\n|}\n<gallery>\nB.jpg|[[G]]\n</gallery>\n[[Kept]]'), ['Kept']));
test('reference sections skipped', () => assert.deepEqual(extractLinks('[[A]]\n== See also ==\n* [[B]]\n== External links ==\n* [[C]]\n== Further reading ==\n[[D]]'), ['A', 'B']));
test('namespaces and interwiki dropped', () => assert.deepEqual(extractLinks('[[Category:Tea]] [[wikt:tea]] [[:fr:Thé]] [[Help:X]] [[Tea]]'), ['Tea']));
test('normalizeTitle', () => {
  assert.equal(normalizeTitle('green_tea#x'), 'Green tea');
  assert.equal(normalizeTitle('AT&amp;T'), 'AT&T');
  assert.equal(normalizeTitle('Talk:Tea'), null);
});

test('"See" hatnote and annotated links', () => assert.deepEqual(extractLinks('{{See|Front-facing camera|Selfie}}\n* {{annotated link|Chemosynthesis}}'), ['Front-facing camera', 'Selfie', 'Chemosynthesis']));
test('other uses points to the disambiguation page', () => assert.deepEqual(extractLinks('{{Other uses}}\nText.', 'Camera'), ['Camera (disambiguation)']));
test('about hatnote', () => {
  assert.deepEqual(extractLinks('{{About|the drink|other uses}}', 'Tea'), ['Tea (disambiguation)']);
  assert.deepEqual(extractLinks('{{About|the drink|the plant|Camellia sinensis|other uses|Tea (disambiguation)}}', 'Tea'), ['Camellia sinensis', 'Tea (disambiguation)']);
});
test('for and distinguish hatnotes', () => assert.deepEqual(extractLinks('{{For|the band|Tea (band)}}\n{{Distinguish|Tee|Té}}'), ['Tea (band)', 'Tee', 'Té']));

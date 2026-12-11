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

test('wikitable: first link per row', () => assert.deepEqual(extractLinks('{| class="wikitable sortable"\n! No. !! Athlete !! Nation\n|-\n! 1\n| [[Michael Phelps]] || [[United States]] || [[Swimming]]\n|-\n! 2\n| [[Katie Ledecky]] || [[United States]]\n|}'), ['Michael Phelps', 'Katie Ledecky']));
test('wikitable: header-only rows give no link', () => assert.deepEqual(extractLinks('{| class="wikitable"\n! [[Gold medal]] !! Name\n|-\n| [[Tea]]\n|}'), ['Tea']));
test('wikitable: sortname (nolink is plain text, so the next link is first)', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n| {{sortname|Michael|Phelps}} || {{flagIOC|USA}}\n|-\n| {{sortname|Ian|Thorpe|Ian Thorpe (swimmer)}}\n|-\n| {{sortname|A|B|nolink=1}} || [[Japan]]\n|}'), ['Michael Phelps', 'Ian Thorpe (swimmer)', 'Japan']));
test('sortname in a paragraph', () => assert.deepEqual(extractLinks('Won by {{sortname|Mark|Spitz}}.'), ['Mark Spitz']));
test('wikitable: red or unknown first link still blocks', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n| [[Nobody Yet]] || [[Japan]]\n|}'), ['Nobody Yet']));
test('wikitable: file before the name', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n| [[File:Flag.svg|20px]] [[Tea]]\n|}'), ['Tea']));
test('wikitable: cell attributes and wrappers', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n| style="text-align:left" | {{nowrap|[[Green tea]]}}\n|}'), ['Green tea']));
test('wikitable: nested tables ignored', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n|\n{|\n| [[Inner]]\n|}\n[[Outer]]\n|}'), ['Outer']));
test('wikitable: rows without a leading |- and a caption', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|+ Champions of [[Tea]]\n| [[Oolong]]\n|-\n| [[Sencha]]\n|}'), ['Oolong', 'Sencha']));
test('clade tables still skipped', () => assert.deepEqual(extractLinks('{| class="clade"\n| [[Squid]]\n|}'), []));
test('sortname with dab= links the disambiguated article', () => assert.deepEqual(extractLinks('By {{sortname|Takashi|Ono|dab=gymnast}}.'), ['Takashi Ono (gymnast)']));
test('wikitable class without quotes, or in single quotes', () => {
  assert.deepEqual(extractLinks('{| class=wikitable\n|-\n| [[Tea]] || [[Japan]]\n|}'), ['Tea']);
  assert.deepEqual(extractLinks("{| class='wikitable sortable' style=\"x\"\n|-\n| [[Oolong]] || [[China]]\n|}"), ['Oolong']);
});
test('flag and flagcountry link the country; flagicon and flagu do not', () => {
  assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n| {{flag|Afghanistan}} – Islamic Emirate || [[UN]]\n|-\n| {{flagicon|Japan}} [[Tokyo]]\n|-\n| {{flagu|Chile}} [[Santiago]]\n|-\n| {{flagcountry|USA}}\n|}'), ['Afghanistan', 'Tokyo', 'Santiago', 'USA']);
});
test('sortname with an empty nolink= still links', () => assert.deepEqual(extractLinks('By {{sortname|Mark|Spitz|nolink=}}.'), ['Mark Spitz']));
test('wikitable: a link to a section of this page does not block the row', () => assert.deepEqual(extractLinks('{| class="wikitable"\n|-\n| [[Main#Sec|s]] [[Tea]]\n|}', 'Main'), ['Tea']));

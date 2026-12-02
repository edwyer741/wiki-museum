// Fetches a Wikipedia article and turns it into simple data for the museum:
//
//   { title, sections: [ { title, seeAlso, blocks: [ block, ... ] } ] }
//
// A block is one paragraph, list or subheading:
//   { type: 'text' | 'heading', text, segments, clusters, links }
//   - segments: the text split into plain parts and link parts (for reading)
//   - links: titles of main articles this block links to (these become doors)
//   - clusters: the same links, grouped when they're right next to each other

const API = 'https://en.wikipedia.org/w/api.php';

// Wikipedia asks apps to identify themselves. Browsers don't allow setting
// User-Agent, so this header is Wikipedia's recommended alternative.
const APP_ID = 'WikiMuseum/0.1 (browser game prototype)';

export async function fetchArticle(title) {
  const params = new URLSearchParams({
    action: 'parse',
    page: title,
    prop: 'text',
    format: 'json',
    formatversion: '2',
    redirects: '1', // follow redirects, e.g. "Octopi" -> "Octopus"
    disableeditsection: '1',
    disabletoc: '1',
    origin: '*', // allows calling the API from a web page
  });
  const response = await fetch(`${API}?${params}`, {
    headers: { 'Api-User-Agent': APP_ID },
  });
  if (!response.ok) throw new Error(`Wikipedia returned ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(data.error.info);
  return parseArticle(data.parse.title, data.parse.text);
}

// Link prefixes that are NOT main articles (images, help pages, etc).
const NAMESPACES = new Set([
  'media', 'special', 'talk', 'user', 'user talk', 'wikipedia',
  'wikipedia talk', 'wp', 'project', 'file', 'file talk', 'image',
  'mediawiki', 'mediawiki talk', 'template', 'template talk', 'help',
  'help talk', 'category', 'category talk', 'portal', 'portal talk', 'draft',
  'draft talk', 'timedtext', 'timedtext talk', 'module', 'module talk',
  'book', 'education program', 'gadget', 'gadget definition', 'topic', 'mos',
  'wiktionary', 'wikt', 'w', 's', 'q', 'n', 'b', 'v', 'c', 'commons', 'meta',
]);

// Parts of the page we never turn into exhibits.
const REMOVE = [
  'style', 'script', 'link', 'meta',
  '.mw-editsection', 'sup.reference', '.reference', '.reflist', '.references',
  '.mw-references-wrap', '.navbox', '.navbox-styles', '.vertical-navbox',
  '.metadata', '.ambox', '.sistersitebox', '.shortdescription', '.toc', '#toc',
  '.infobox', // infobox links: undecided, left out for now (see DESIGN.md)
  'figure', '.thumb', '.gallery', '.mw-empty-elt', '.noprint',
  '.mw-cite-backlink', '.side-box',
].join(',');

// Sections whose names are only these words are reference lists: skipped.
const REFERENCE_WORDS = new Set([
  'references', 'reference', 'notes', 'note', 'citations', 'citation',
  'sources', 'source', 'bibliography', 'further', 'reading', 'external',
  'links', 'footnotes', 'works', 'cited', 'general', 'and', 'explanatory',
  'literature', 'selected', 'primary', 'secondary',
]);

function isReferenceSection(name) {
  const words = name.toLowerCase().split(/[\s,&]+/).filter(Boolean);
  return words.length > 0 && words.every((w) => REFERENCE_WORDS.has(w));
}

// Returns the article title a link points to, or null if it isn't a link to
// an existing main Wikipedia article.
export function linkTarget(a) {
  const href = a.getAttribute('href') || '';
  if (!href.startsWith('/wiki/')) return null; // external, red link, or #anchor
  if (a.classList.contains('new')) return null; // red link (no article)
  if (a.classList.contains('mw-selflink')) return null; // links to itself
  if (a.classList.contains('extiw')) return null; // another wiki
  let title;
  try {
    title = decodeURIComponent(href.slice(6));
  } catch {
    return null;
  }
  title = title.split('#')[0].replace(/_/g, ' ').trim();
  if (!title) return null;
  const colon = title.indexOf(':');
  if (colon > 0 && NAMESPACES.has(title.slice(0, colon).toLowerCase())) {
    return null;
  }
  return title;
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();

// Splits a block's text into plain and link segments, in reading order.
function toSegments(el) {
  const segments = [];
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        segments.push({ text: child.textContent });
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.tagName === 'A' && linkTarget(child)) {
          segments.push({ text: child.textContent, link: linkTarget(child) });
        } else {
          // Put list items on their own lines.
          if (child.tagName === 'LI' && segments.length) {
            segments.push({ text: '\n' });
          }
          walk(child);
        }
      }
    }
  };
  walk(el);
  // Tidy whitespace while keeping list line breaks.
  return segments
    .map((s) => ({ ...s, text: s.text.replace(/[ \t\r]+/g, ' ') }))
    .filter((s) => s.text !== '');
}

// Text between two links that still counts as "right next to each other":
// nothing, a comma, "and", "or", a slash, a dash, or a new list line.
const CONNECTOR = /^(|,|;|\/|&|-|–|—|and|or|,\s*and|,\s*or)$/i;

// Finds a block's links, grouped into clusters of links that sit right next
// to each other in the text (for example "squid, cuttlefish and nautilus",
// or the items of a list). Each cluster becomes a row of side-by-side doors.
function findLinks(segments, seen) {
  const clusters = [];
  let current = null;
  let gap = '';
  for (const seg of segments) {
    if (seg.link && !seen.has(seg.link)) {
      seen.add(seg.link); // one door per article per section
      if (current && CONNECTOR.test(gap.trim())) current.push(seg.link);
      else clusters.push((current = [seg.link]));
      gap = '';
    } else {
      gap += seg.text;
    }
  }
  return clusters;
}

function makeBlock(el, seen) {
  const segments = toSegments(el);
  const clusters = findLinks(segments, seen);
  const text = clean(el.textContent);
  if (!text && !clusters.length) return null;
  return { type: 'text', text, segments, clusters, links: clusters.flat() };
}

function headingLevel(el) {
  const h = el.matches('h2,h3,h4,h5,h6') ? el : el.querySelector('h2,h3,h4,h5,h6');
  if (!h || !(el === h || el.classList.contains('mw-heading'))) return 0;
  return Number(h.tagName[1]);
}

export function parseArticle(title, html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('.mw-parser-output') || doc.body;
  root.querySelectorAll(REMOVE).forEach((el) => el.remove());

  const sections = [];
  let current = { title: 'Introduction', seeAlso: false, blocks: [], seen: new Set() };
  let skipping = false;

  const visit = (el) => {
    const level = headingLevel(el);
    if (level === 2) {
      sections.push(current);
      const name = clean(el.textContent);
      skipping = isReferenceSection(name);
      current = {
        title: name,
        seeAlso: /^see also$/i.test(name),
        blocks: [],
        seen: new Set(),
      };
      return;
    }
    if (skipping) return;
    if (level > 2) {
      const name = clean(el.textContent);
      if (!isReferenceSection(name)) {
        current.blocks.push({ type: 'heading', text: name, segments: [], clusters: [], links: [] });
      }
      return;
    }
    if (el.matches('p, ul, ol, dl, blockquote, div.hatnote')) {
      const block = makeBlock(el, current.seen);
      if (block) current.blocks.push(block);
    } else if (el.tagName === 'DIV') {
      // Wrappers such as multi-column lists: look at what's inside.
      for (const child of el.children) visit(child);
    }
  };
  for (const el of root.children) visit(el);
  sections.push(current);

  return {
    title,
    sections: sections
      // Drop empty sections, and trailing subheadings with nothing under them.
      .map(({ seen, ...s }) => s)
      .filter((s) => s.blocks.some((b) => b.type === 'text')),
  };
}

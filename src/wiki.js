// Fetches a Wikipedia article and turns it into simple data for the museum:
//
//   { title, sections: [ { title, seeAlso, blocks: [ block, ... ] } ] }
//
// A block is one paragraph, list or subheading:
//   { type: 'text' | 'heading', text, segments, clusters, links }
//   - segments: the text split into plain parts and link parts (for reading)
//   - links: titles of main articles this block links to (these become doors)
//   - clusters: the same links, grouped when they're right next to each other
//
// A data table is one block too, with table: true and its caption (see
// tables.js): one line per row, at most one door per row.

import { tableBlock } from './tables.js';

const API = 'https://en.wikipedia.org/w/api.php';

// Wikipedia asks apps to identify themselves. Browsers don't allow setting
// User-Agent, so this header is Wikipedia's recommended alternative.
const APP_ID = 'WikiMuseum/0.1 (browser game prototype)';

// How long borrowing pictures may take, in milliseconds. The very first
// article of a visit gets longer, because the first connection to
// Wikipedia is slower to get going.
const BORROW_MS = 800;
const FIRST_BORROW_MS = 1600;
let firstArticle = true;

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
  const article = parseArticle(data.parse.title, data.parse.text);
  // Pictures are borrowed from linked articles when this one is short of them.
  // All borrowing shares one time limit (0.8 seconds, or 1.6 for the first
  // article); if it runs out, or anything goes wrong, the article simply
  // keeps its own pictures.
  const signal = AbortSignal.timeout(firstArticle ? FIRST_BORROW_MS : BORROW_MS);
  firstArticle = false;
  const pagesPromise = needsBorrowing(article, 2)
    ? fetchPageImages(borrowCandidates(article), signal).catch(() => [])
    : Promise.resolve([]);
  await addImageCredits(article); // runs while the page-image request is out
  const pages = await pagesPromise;
  article.borrowed = needsBorrowing(article) && pages.length
    ? await borrowedWithCredits(pages, article, signal).catch(() => [])
    : [];
  return article;
}

// An article's title on Wikipedia today: follows a redirect (a renamed
// article leaves one behind). On any error, the title as given.
export async function currentTitle(title) {
  try {
    const params = new URLSearchParams({
      action: 'query', titles: title, redirects: '1', format: 'json', formatversion: '2', origin: '*',
    });
    const response = await fetch(`${API}?${params}`, { headers: { 'Api-User-Agent': APP_ID } });
    if (!response.ok) return title;
    const { query } = await response.json();
    return query?.redirects?.at(-1)?.to ?? query?.pages?.[0]?.title ?? title;
  } catch {
    return title;
  }
}

// Decides whether an article is short of pictures. It counts the different
// picture files on the page and compares them with the number of paragraphs
// (text blocks). Fewer pictures than paragraphs (times the factor) means
// the walls would look bare, so we should borrow pictures from other pages.
export function needsBorrowing(article, factor = 1) {
  const blocks = article.sections.flatMap((s) => s.blocks);
  const files = new Set(blocks.flatMap((b) => (b.images ?? []).map((i) => i.file)));
  const textCount = blocks.filter((b) => b.type === 'text').length;
  return files.size < factor * textCount;
}

// Lists the pages we could borrow pictures from (the "doors"), in reading
// order, without repeats and never the article itself. If there are more
// than the limit, we take turns between sections (first link of each
// section, then the second of each, and so on) so every part of the
// article gets a fair share.
export function borrowCandidates(article, limit = 50) {
  const seen = new Set([article.title]);
  const perSection = article.sections.map((section) => {
    const titles = [];
    for (const block of section.blocks) {
      if (block.type !== 'text') continue;
      for (const link of block.links ?? []) {
        if (seen.has(link)) continue;
        seen.add(link);
        titles.push(link);
      }
    }
    return titles;
  });
  const result = [];
  for (let round = 0; result.length < limit; round++) {
    let tookAny = false;
    for (const titles of perSection) {
      if (round < titles.length && result.length < limit) {
        result.push(titles[round]);
        tookAny = true;
      }
    }
    if (!tookAny) break;
  }
  return result;
}

// Looks up the author and license of each file, 50 at a time. Rule: only
// images hosted on Wikimedia Commons are kept, because Commons only accepts
// free files. ("Non-free" images, like logos, are stored on English Wikipedia
// itself and used there under fair use.) Files that aren't on Commons are
// simply missing from the result. With largeWidth, each entry also gets a
// bigger thumbnail of that width in "large".
async function fetchCredits(files, { signal, largeWidth } = {}) {
  const credits = new Map();
  for (let i = 0; i < files.length; i += 50) {
    const batch = files.slice(i, i + 50);
    const params = new URLSearchParams({
      action: 'query',
      prop: 'imageinfo',
      iiprop: largeWidth ? 'extmetadata|url' : 'extmetadata',
      iiextmetadatafilter: 'Artist|LicenseShortName',
      titles: batch.join('|'),
      format: 'json',
      formatversion: '2',
      origin: '*',
    });
    if (largeWidth) params.set('iiurlwidth', String(largeWidth));
    const response = await fetch(`${API}?${params}`, {
      headers: { 'Api-User-Agent': APP_ID },
      signal,
    });
    const data = await response.json();
    // The API may tidy up titles; map its version back to ours.
    const original = new Map((data.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const page of data.query.pages) {
      if (page.imagerepository !== 'shared') continue; // not on Commons
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata ?? {};
      const artistHtml = meta.Artist?.value ?? '';
      const credit = {
        artist: clean(new DOMParser().parseFromString(artistHtml, 'text/html').body.textContent) || 'Unknown author',
        license: meta.LicenseShortName?.value ?? 'See Wikimedia Commons',
      };
      if (largeWidth && info?.thumburl) credit.large = info.thumburl;
      credits.set(original.get(page.title) ?? page.title, credit);
    }
  }
  return credits;
}

// Looks up each of the article's own images' author and license, and removes
// images that aren't freely licensed.
async function addImageCredits(article) {
  const blocks = article.sections.flatMap((s) => s.blocks);
  const images = blocks.flatMap((b) => b.images ?? []);
  let credits = new Map();
  try {
    credits = await fetchCredits(images.map((img) => img.file));
  } catch (err) {
    console.warn('Could not get image licenses; leaving images out.', err);
  }
  for (const block of blocks) {
    if (!block.images) continue;
    block.images = block.images.filter((img) => credits.has(img.file));
    for (const img of block.images) img.credit = credits.get(img.file);
  }
}

// Asks Wikipedia for the main picture of each page (free pictures only), in
// one request. Returns [{ from, file, src, aspect }], where "from" is the
// title we asked about (the door), in the same order as the titles.
async function fetchPageImages(titles, signal) {
  if (!titles.length) return [];
  const params = new URLSearchParams({
    action: 'query',
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: '250',
    pilicense: 'free',
    redirects: '1',
    titles: titles.join('|'),
    format: 'json',
    formatversion: '2',
    origin: '*',
  });
  const response = await fetch(`${API}?${params}`, {
    headers: { 'Api-User-Agent': APP_ID },
    signal,
  });
  const { query } = await response.json();
  // Follow each title through "tidied up" and "redirected" to the real page.
  const tidied = new Map((query?.normalized ?? []).map((n) => [n.from, n.to]));
  const redirected = new Map((query?.redirects ?? []).map((r) => [r.from, r.to]));
  const pages = new Map((query?.pages ?? []).map((p) => [p.title, p]));
  const result = [];
  for (const from of titles) {
    const tidy = tidied.get(from) ?? from;
    const page = pages.get(redirected.get(tidy) ?? tidy);
    const thumb = page?.thumbnail;
    if (!page?.pageimage || !thumb?.source || !(thumb.width > 0 && thumb.height > 0)) continue;
    result.push({
      from,
      file: `File:${page.pageimage.replace(/_/g, ' ')}`,
      src: thumb.source,
      aspect: thumb.width / thumb.height,
    });
  }
  return result;
}

// Turns the page images into borrowed pictures: skips pictures the article
// already shows or that an earlier door already gave, then keeps only those
// with a free license on Commons.
async function borrowedWithCredits(pages, article, signal) {
  const taken = new Set(article.sections.flatMap((s) => s.blocks).flatMap((b) => (b.images ?? []).map((i) => i.file)));
  const fresh = [];
  for (const page of pages) {
    if (taken.has(page.file)) continue;
    taken.add(page.file);
    fresh.push(page);
  }
  if (!fresh.length) return [];
  const credits = await fetchCredits(fresh.map((p) => p.file), { signal, largeWidth: 960 });
  return fresh.filter((p) => credits.has(p.file)).map((p) => {
    const { large, ...credit } = credits.get(p.file);
    return { file: p.file, src: p.src, large: large ?? p.src, caption: p.from, aspect: p.aspect, credit, from: p.from };
  });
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
  '.mw-empty-elt', '.noprint',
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

// --- Images ----------------------------------------------------------------
//
// An image: { file, src, large, caption, aspect, credit }
//   - file: its Wikipedia file name, e.g. "File:Octopus2.jpg"
//   - src: a small thumbnail (for the wall); large: a bigger one (for E)
//   - aspect: width / height
//   - credit: { artist, license }, added after parsing

const MIN_IMAGE_SIZE = 100; // smaller pictures are icons, not exhibits

const absolute = (url) => (url.startsWith('//') ? `https:${url}` : url);

function readImage(img, caption) {
  const w = Number(img.getAttribute('width'));
  const h = Number(img.getAttribute('height'));
  if (!(w >= MIN_IMAGE_SIZE && h >= MIN_IMAGE_SIZE * 0.6)) return null;
  const link = img.closest('a[href^="/wiki/File:"]');
  const src = img.getAttribute('src');
  if (!link || !src) return null;
  let file;
  try {
    file = decodeURIComponent(link.getAttribute('href').slice(6)).replace(/_/g, ' ');
  } catch {
    return null;
  }
  // The "2x" version listed in srcset is a standard, sharper size.
  const srcset = (img.getAttribute('srcset') ?? '').split(',').map((s) => s.trim().split(' ')[0]);
  const large = srcset.filter(Boolean).at(-1) ?? src;
  // Use the caption, else the image's description, else its file name.
  // (Some descriptions are placeholders like "See adjacent text.")
  const fileName = file.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '');
  const alt = img.getAttribute('alt') ?? '';
  const usefulAlt = /^see (adjacent|caption|text)/i.test(alt.trim()) ? '' : alt;
  return {
    file,
    src: absolute(src),
    large: absolute(large),
    caption: clean(caption || usefulAlt || fileName),
    aspect: w / h,
  };
}

// Finds the images inside an element (a figure, a gallery, ...) and removes
// those elements so their captions don't end up in the paragraph text.
// .tsingle = one picture inside a "multiple image" box (.tmulti).
const FIGURE = 'figure, .gallerybox, .tsingle';

function takeImages(el, found) {
  const figures = el.matches(FIGURE) ? [el] : [...el.querySelectorAll(FIGURE)];
  for (const fig of figures) {
    const isMedia = /Video|Audio/.test(fig.getAttribute('typeof') ?? '');
    const img = fig.querySelector('img');
    let caption = fig.querySelector('figcaption, .gallerytext, .thumbcaption')?.textContent;
    if (!caption && fig.matches('.tsingle')) {
      // No caption of its own: use the box's shared caption.
      const box = fig.closest('.tmulti');
      caption = [...(box?.querySelectorAll('.thumbcaption') ?? [])]
        .find((c) => !c.closest('.tsingle'))?.textContent;
    }
    const image = !isMedia && img && readImage(img, caption);
    if (image) found.push(image);
  }
  for (const fig of figures) fig.remove();
  if (el.matches('.tmulti')) el.remove();
  else el.querySelectorAll('.tmulti').forEach((box) => box.remove());
}

// --- Sections ----------------------------------------------------------------

function headingLevel(el) {
  const h = el.matches('h2,h3,h4,h5,h6') ? el : el.querySelector('h2,h3,h4,h5,h6');
  if (!h || !(el === h || el.classList.contains('mw-heading'))) return 0;
  return Number(h.tagName[1]);
}

export function parseArticle(title, html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('.mw-parser-output') || doc.body;

  // Images waiting to be attached to the next paragraph. An image belongs to
  // the paragraph right after it (that's how Wikipedia articles place them).
  // The infobox's main picture starts the list, so it goes with the intro.
  let pending = [];
  const seenFiles = new Set();
  const addImages = (images) => {
    for (const img of images) {
      if (seenFiles.has(img.file)) continue;
      seenFiles.add(img.file);
      pending.push(img);
    }
  };
  const infoboxImg = root.querySelector('.infobox img');
  if (infoboxImg) {
    const caption = root.querySelector('.infobox .infobox-caption')?.textContent;
    const image = readImage(infoboxImg, caption);
    if (image) addImages([image]);
  }

  root.querySelectorAll(REMOVE).forEach((el) => el.remove());

  const sections = [];
  let current = { title: 'Introduction', seeAlso: false, blocks: [], seen: new Set() };
  let skipping = false;

  // Images left over at the end of a section go with its last paragraph.
  const flushImages = () => {
    const last = current.blocks.findLast((b) => b.type === 'text');
    if (last && pending.length) last.images = [...(last.images ?? []), ...pending];
    pending = [];
  };

  const visit = (el) => {
    const level = headingLevel(el);
    if (level === 2) {
      flushImages();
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
    if (el.matches('table.wikiepisodetable')) {
      // Episode tables build their rows from a template the race map can't
      // read, so their doors would be ones races don't know about: skipped.
    } else if (el.matches('table.wikitable')) {
      // A data table: one door per row (see tables.js). Pictures waiting
      // for a paragraph keep waiting for the next one (those left at the
      // end of a section can still hang in the table's rooms).
      const block = tableBlock(el, current.seen, linkTarget);
      if (block) current.blocks.push(block);
    } else if (el.matches('figure, .gallery, .gallerybox, .tmulti')) {
      const found = [];
      takeImages(el, found);
      addImages(found);
    } else if (el.matches('p, ul, ol, dl, blockquote, div.hatnote')) {
      const found = [];
      takeImages(el, found); // pictures tucked inside the paragraph itself
      addImages(found);
      const block = makeBlock(el, current.seen);
      if (block) {
        if (pending.length) block.images = pending;
        pending = [];
        current.blocks.push(block);
      }
    } else if (el.tagName === 'DIV') {
      // Wrappers such as multi-column lists: look at what's inside.
      for (const child of [...el.children]) visit(child);
    }
  };
  for (const el of [...root.children]) visit(el);
  flushImages();
  sections.push(current);

  return {
    title,
    sections: sections
      // Drop empty sections, and trailing subheadings with nothing under them.
      .map(({ seen, ...s }) => s)
      .filter((s) => s.blocks.some((b) => b.type === 'text')),
  };
}

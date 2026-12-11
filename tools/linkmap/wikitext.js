// Pulls an article's door links out of its wikitext (the source text editors
// type), following the same rules as src/wiki.js uses on the finished page:
// links in paragraphs, lists, quotes and "Main article" lines become doors;
// each row of a data table ("wikitable") gives one door, its first link (see
// src/tables.js); infoboxes, navigation boxes, other tables, pictures,
// references and the reference sections at the end don't.

// Same list as src/wiki.js (copied: that file needs a browser to run).
const NAMESPACES = new Set([
  'media', 'special', 'talk', 'user', 'user talk', 'wikipedia',
  'wikipedia talk', 'wp', 'project', 'file', 'file talk', 'image',
  'mediawiki', 'mediawiki talk', 'template', 'template talk', 'help',
  'help talk', 'category', 'category talk', 'portal', 'portal talk', 'draft',
  'draft talk', 'timedtext', 'timedtext talk', 'module', 'module talk',
  'book', 'education program', 'gadget', 'gadget definition', 'topic', 'mos',
  'wiktionary', 'wikt', 'w', 's', 'q', 'n', 'b', 'v', 'c', 'commons', 'meta',
]);

// Same words as src/wiki.js: a section named only with these is skipped.
const REFERENCE_WORDS = new Set([
  'references', 'reference', 'notes', 'note', 'citations', 'citation',
  'sources', 'source', 'bibliography', 'further', 'reading', 'external',
  'links', 'footnotes', 'works', 'cited', 'general', 'and', 'explanatory',
  'literature', 'selected', 'primary', 'secondary',
]);

// "Main article: X" style lines. The game turns these into doors.
const HATNOTES = new Set([
  'main', 'main article', 'main articles', 'main list', 'see also', 'seealso',
  'see', 'see main', 'further', 'further information', 'details', 'distinguish',
]);

// The "For other uses, see …" line at the top of an article, and friends.
// Returns the pages they link to. "dab" = the article's disambiguation page.
function topHatnote(lower, args, pageTitle) {
  const dab = (t) => (t ? [`${t} (disambiguation)`] : []);
  switch (lower) {
    case 'annotated link':
      return args.slice(0, 1);
    case 'other uses': case 'otheruses': case 'other uses of':
      return args.length ? args : dab(pageTitle);
    case 'about': {
      const pages = args.filter((_, i) => i >= 2 && i % 2 === 0);
      return args.length <= 2 || args.length % 2 === 0 ? [...pages, ...dab(pageTitle)] : pages;
    }
    case 'for':
      return args.length > 1 ? args.slice(1) : dab(pageTitle);
    case 'redirect':
      return args.length > 2 ? args.filter((_, i) => i >= 2 && i % 2 === 0) : dab(args[0]);
    default:
      return null;
  }
}

// Templates that are boxes beside or below the text, never doors.
const BLOCK_NAME = /^(infobox|navbox|sidebar|taxobox|speciesbox|automatic taxobox|ambox|multiple issues|short description|use |good article|featured article|coord|portal|sister|commons|reflist|cite)/i;

// Multi-line templates that still sit in the text (the game keeps quotes).
const INLINE_ANYWAY = /^(quote|blockquote|quotation|cquote|quote box)$/i;

// Tags whose whole content is left out.
const DROP_TAGS = ['ref', 'nowiki', 'math', 'gallery', 'syntaxhighlight', 'source',
  'pre', 'score', 'timeline', 'imagemap', 'graph', 'chem', 'ce', 'mapframe', 'templatedata'];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// Interwiki prefixes look like language codes: "fr:", "zh-yue:", "simple:".
const LANGUAGE = /^([a-z]{2,3}(-[a-z]{2,8})*|simple)$/;

export function normalizeTitle(raw) {
  let t = decodeEntities(raw).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.startsWith(':')) t = t.slice(1).trim();
  t = t.split('#')[0].trim();
  if (!t) return null;
  const colon = t.indexOf(':');
  if (colon > 0) {
    const prefix = t.slice(0, colon).trim();
    if (NAMESPACES.has(prefix.toLowerCase()) || LANGUAGE.test(prefix)) return null;
  }
  const first = String.fromCodePoint(t.codePointAt(0));
  return first.toUpperCase() + t.slice(first.length);
}

function isReferenceSection(name) {
  const words = name.toLowerCase().split(/[\s,&]+/).filter(Boolean);
  return words.length > 0 && words.every((w) => REFERENCE_WORDS.has(w));
}

// Removes comments and tags whose content never becomes doors.
function stripTags(text) {
  let t = text.replace(/<!--[\s\S]*?(-->|$)/g, '');
  for (const tag of DROP_TAGS) {
    t = t.replace(new RegExp(`<${tag}(\\s[^>]*)?/>`, 'gi'), '');
    t = t.replace(new RegExp(`<${tag}(\\s[^>]*)?>[\\s\\S]*?(</${tag}\\s*>|$)`, 'gi'), '');
  }
  return t;
}

// Keeps only the text of sections the game shows (drops "References" etc.).
function keepShownSections(text) {
  const out = [];
  let skipping = false;
  for (const line of text.split('\n')) {
    const h = /^==([^=].*?)==\s*$/.exec(line);
    if (h) skipping = isReferenceSection(h[1].trim());
    else if (!skipping) out.push(line);
  }
  return out.join('\n');
}

// Index just past the "}}" matching the "{{" at i, or text.length.
function templateEnd(text, i) {
  let depth = 0;
  for (let j = i; j < text.length - 1; j++) {
    if (text[j] === '{' && text[j + 1] === '{') { depth++; j++; }
    else if (text[j] === '}' && text[j + 1] === '}') { depth--; j++; if (depth === 0) return j + 1; }
  }
  return text.length;
}

// Index just past the "]]" matching the "[[" at i, or -1.
function linkEnd(text, i) {
  let depth = 0;
  for (let j = i; j < text.length - 1; j++) {
    if (text[j] === '[' && text[j + 1] === '[') { depth++; j++; }
    else if (text[j] === ']' && text[j + 1] === ']') { depth--; j++; if (depth === 0) return j + 1; }
    else if (text[j] === '\n' && depth === 1 && text[j + 1] === '\n') return -1; // unclosed
  }
  return -1;
}

// Index just past the "|}" line closing the table opened at i.
function tableEnd(text, i) {
  let depth = 0;
  let j = i;
  while (j < text.length) {
    const lineEnd = text.indexOf('\n', j);
    const line = text.slice(j, lineEnd === -1 ? text.length : lineEnd).trimStart();
    if (line.startsWith('{|')) depth++;
    else if (line.startsWith('|}')) depth--;
    j = lineEnd === -1 ? text.length : lineEnd + 1;
    if (depth === 0) return j;
  }
  return text.length;
}

// Splits a template's inside on its top-level "|" characters.
function splitArgs(inner) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let j = 0; j < inner.length; j++) {
    const two = inner.slice(j, j + 2);
    if (two === '{{' || two === '[[') { depth++; j++; }
    else if (two === '}}' || two === ']]') { depth--; j++; }
    else if (inner[j] === '|' && depth === 0) { parts.push(inner.slice(start, j)); start = j + 1; }
  }
  parts.push(inner.slice(start));
  return parts;
}

// A data table: Wikipedia's "wikitable" class on the opening "{|" line.
const WIKITABLE = /\bclass\s*=\s*("[^"]*|'[^']*|)\bwikitable\b/i;

// Each row of a data table gives at most one door: its first link, the same
// rule as src/tables.js. Rows with only header cells give none, a first link
// that isn't a usable article still blocks its row (never a later link), and
// tables nested in a cell are ignored.
function scanTable(table, emit, pageTitle) {
  const lines = table.split('\n').slice(1); // drop the "{|" line
  let body = lines.join('\n');
  // Nested tables: cut out whole.
  for (let i = body.search(/(^|\n)\{\|/); i !== -1; i = body.search(/(^|\n)\{\|/)) {
    const start = body[i] === '\n' ? i + 1 : i;
    body = body.slice(0, start) + body.slice(tableEnd(body, start));
  }
  const rows = [[]];
  for (const line of body.split('\n')) {
    const t = line.trimStart();
    if (t.startsWith('|-')) rows.push([]);
    else if (t.startsWith('|}') || t.startsWith('|+')) continue; // the end, a caption
    else rows.at(-1).push(line);
  }
  for (const row of rows) {
    if (!row.some((l) => l.trimStart().startsWith('|'))) continue; // header row
    let first = null;
    scan(row.join('\n'), (raw) => {
      // A link to a section of this same page isn't a link to an article
      // (the page shows it as a jump within the page), so it doesn't count.
      const title = normalizeTitle(raw);
      const samePage = raw.includes('#') && title === normalizeTitle(pageTitle || ' ');
      if (first === null && title && !samePage) first = raw;
    }, pageTitle);
    if (first !== null) emit(first);
  }
}

function scan(text, emit, pageTitle) {
  let i = 0;
  while (i < text.length) {
    const atLineStart = i === 0 || text[i - 1] === '\n';
    if (text.startsWith('{|', i) && atLineStart) {
      const end = tableEnd(text, i);
      const table = text.slice(i, end);
      if (WIKITABLE.test(table.split('\n', 1)[0])) scanTable(table, emit, pageTitle);
      i = end;
    } else if (text.startsWith('{{', i)) {
      const end = templateEnd(text, i);
      const inner = text.slice(i + 2, end - 2);
      const args = splitArgs(inner);
      const name = args[0].replace(/_/g, ' ').replace(/\s+/g, ' ').trim().replace(/^template:/i, '');
      const lower = name.toLowerCase();
      const unnamed = args.slice(1).filter((a) => !/^\s*[\w ]+\s*=/.test(a)).map((a) => a.trim());
      const top = topHatnote(lower, unnamed, pageTitle);
      if (lower === 'sortname') {
        // {{sortname|First|Last}} links "First Last", or its third argument;
        // dab=x makes it "First Last (x)".
        const nolink = args.slice(1).some((a) => /^\s*nolink\s*=\s*\S/.test(a));
        const dab = args.slice(1).map((a) => /^\s*dab\s*=(.*)$/s.exec(a)?.[1].trim()).find(Boolean);
        const name = `${unnamed[0] ?? ''} ${unnamed[1] ?? ''}`.trim();
        const target = unnamed[2] || (dab ? `${name} (${dab})` : name);
        if (!nolink && target) emit(target);
      } else if (lower === 'flag' || lower === 'flagcountry') {
        // {{flag|Japan}}: a small flag picture, then a link to the country.
        if (unnamed[0]) emit(unnamed[0]);
      } else if (HATNOTES.has(lower)) {
        for (const a of unnamed) if (a) emit(a);
      } else if (top) {
        for (const a of top) if (a) emit(a);
      } else if (BLOCK_NAME.test(name)) {
        // a box: no doors
      } else if (atLineStart && inner.includes('\n') && !INLINE_ANYWAY.test(name)) {
        // a multi-line template starting its own line: a box
      } else {
        scan(inner, emit, pageTitle);
      }
      i = end;
    } else if (text.startsWith('[[', i)) {
      const end = linkEnd(text, i);
      if (end === -1) { i += 2; continue; }
      const inner = text.slice(i + 2, end - 2);
      const target = inner.split('|')[0];
      if (!/^\s*:?\s*(file|image|category|media)\s*:/i.test(target)) emit(target);
      i = end;
    } else {
      i++;
    }
  }
}

// Returns the article's door links, normalized, in first-seen order.
export function extractLinks(wikitext, pageTitle = '') {
  const text = keepShownSections(stripTags(wikitext));
  const seen = new Set();
  const out = [];
  scan(text, (raw) => {
    const t = normalizeTitle(raw);
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }, pageTitle);
  return out;
}

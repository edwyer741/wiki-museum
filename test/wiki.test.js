import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { currentTitle, needsBorrowing, borrowCandidates, fetchArticle } from '../src/wiki.js';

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

// --- fetchArticle: borrowing pictures from linked articles ---------------------

// Node has no browser, so give it linkedom's version of the page parser.
globalThis.DOMParser = DOMParser;
globalThis.Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };

const BARE_HTML = '<div class="mw-parser-output"><p>The <a href="/wiki/Squid">squid</a> and the <a href="/wiki/octopus">octopus</a> swim here.</p></div>';
const figure = (name) => `<figure typeof="mw:File/Thumb"><a href="/wiki/File:${name}"><img src="//x/${name}" width="200" height="150" srcset="//x/${name}2 2x"></a><figcaption>cap ${name}</figcaption></figure>`;
const RICH_HTML = `<div class="mw-parser-output"><p>One <a href="/wiki/Squid">squid</a>.</p>${figure('A.jpg')}${figure('B.jpg')}${figure('C.jpg')}</div>`;
const ONE_FIGURE_HTML = `<div class="mw-parser-output">${figure('Logo.png')}<p>One <a href="/wiki/Squid">squid</a>.</p></div>`;

// A pretend Wikipedia. "setup" says what each kind of request answers.
// Records the "prop" of every request in "requested".
function pretendWikipedia(setup) {
  const requested = [];
  globalThis.fetch = async (url, opts = {}) => {
    const q = new URL(url).searchParams;
    const prop = q.get('action') === 'parse' ? 'parse' : q.get('prop');
    requested.push(prop);
    let body;
    if (prop === 'parse') body = { parse: { title: 'Main', text: setup.html } };
    else if (prop === 'pageimages') {
      const answer = await setup.pageimages(opts);
      body = { query: answer };
    } else body = { query: { pages: await Promise.all(q.get('titles').split('|').map((t) => setup.imageinfo(t, q, opts))) } };
    return { ok: true, json: async () => body };
  };
  return requested;
}
// (linkedom only reads the author text out of a whole page, unlike browsers.)
const commons = (title, extra = {}) => ({
  title,
  imagerepository: 'shared',
  imageinfo: [{ thumburl: `https://big/${title}`, extmetadata: { Artist: { value: '<html><body><b>Ann</b></body></html>' }, LicenseShortName: { value: 'CC BY' } } }],
  ...extra,
});
const pageWith = (title, pageimage) => ({ title, pageimage, thumbnail: { source: `https://small/${pageimage}`, width: 250, height: 200 } });
const everythingOnCommons = (t) => commons(t);

test('fetchArticle borrows door pictures for a bare article', async () => {
  pretendWikipedia({
    html: BARE_HTML,
    pageimages: async () => ({
      normalized: [{ from: 'octopus', to: 'Octopus' }],
      pages: [pageWith('Squid', 'Squid_pic.jpg'), pageWith('Octopus', 'Octo.jpg')],
    }),
    imageinfo: everythingOnCommons,
  });
  const article = await fetchArticle('Main');
  assert.deepEqual(article.borrowed, [
    { file: 'File:Squid pic.jpg', src: 'https://small/Squid_pic.jpg', large: 'https://big/File:Squid pic.jpg', caption: 'Squid', aspect: 1.25, credit: { artist: 'Ann', license: 'CC BY' }, from: 'Squid' },
    { file: 'File:Octo.jpg', src: 'https://small/Octo.jpg', large: 'https://big/File:Octo.jpg', caption: 'octopus', aspect: 1.25, credit: { artist: 'Ann', license: 'CC BY' }, from: 'octopus' },
  ]);
});

test('fetchArticle borrows through a redirected door title', async () => {
  pretendWikipedia({
    html: BARE_HTML,
    pageimages: async () => ({
      normalized: [{ from: 'octopus', to: 'Octopus' }],
      redirects: [{ from: 'Squid', to: 'Calamari' }],
      pages: [pageWith('Calamari', 'Cal.jpg')],
    }),
    imageinfo: everythingOnCommons,
  });
  const article = await fetchArticle('Main');
  assert.equal(article.borrowed.length, 1);
  assert.equal(article.borrowed[0].from, 'Squid');
  assert.equal(article.borrowed[0].caption, 'Squid');
  assert.equal(article.borrowed[0].file, 'File:Cal.jpg');
});

test('borrowed pictures that are not on Commons are dropped', async () => {
  pretendWikipedia({
    html: BARE_HTML,
    pageimages: async () => ({ pages: [pageWith('Squid', 'S.jpg'), pageWith('octopus', 'O.jpg')] }),
    imageinfo: (t) => (t === 'File:S.jpg' ? commons(t, { imagerepository: 'local' }) : commons(t)),
  });
  const article = await fetchArticle('Main');
  assert.deepEqual(article.borrowed.map((b) => b.file), ['File:O.jpg']);
});

test("a door picture that is already the article's own is not borrowed", async () => {
  pretendWikipedia({
    html: `<div class="mw-parser-output"><p>The <a href="/wiki/Squid">squid</a> and the <a href="/wiki/Eel">eel</a>.</p>${figure('Own.jpg')}<p>More text.</p></div>`,
    pageimages: async () => ({ pages: [pageWith('Squid', 'Own.jpg'), pageWith('Eel', 'Eel.jpg')] }),
    imageinfo: everythingOnCommons,
  });
  const article = await fetchArticle('Main');
  assert.deepEqual(article.borrowed.map((b) => b.file), ['File:Eel.jpg']);
});

test('two doors with the same picture borrow it once (the first door)', async () => {
  pretendWikipedia({
    html: BARE_HTML,
    pageimages: async () => ({ pages: [pageWith('Squid', 'Same.jpg'), pageWith('octopus', 'Same.jpg')] }),
    imageinfo: everythingOnCommons,
  });
  const article = await fetchArticle('Main');
  assert.deepEqual(article.borrowed.map((b) => b.from), ['Squid']);
});

test("an article whose own pictures are all non-free borrows", async () => {
  pretendWikipedia({
    html: ONE_FIGURE_HTML,
    pageimages: async () => ({ pages: [pageWith('Squid', 'Squid.jpg')] }),
    imageinfo: (t) => (t === 'File:Logo.png' ? commons(t, { imagerepository: 'local' }) : commons(t)),
  });
  const article = await fetchArticle('Main');
  assert.deepEqual(article.sections.flatMap((s) => s.blocks).flatMap((b) => b.images ?? []), []);
  assert.deepEqual(article.borrowed.map((b) => b.file), ['File:Squid.jpg']);
});

test('a picture-rich article sends no page-image request', async () => {
  const requested = pretendWikipedia({
    html: RICH_HTML,
    pageimages: async () => { throw new Error('should not be asked'); },
    imageinfo: everythingOnCommons,
  });
  const article = await fetchArticle('Main');
  assert.equal(requested.includes('pageimages'), false);
  assert.deepEqual(article.borrowed, []);
  assert.equal(article.sections[0].blocks[0].images.length, 3);
});

test('slow borrowing gives up and keeps own pictures', async () => {
  const requested = pretendWikipedia({
    html: ONE_FIGURE_HTML,
    // Never answers, but rejects as soon as the 0.8 s limit fires.
    pageimages: (opts) => new Promise((resolve, reject) => {
      opts.signal.addEventListener('abort', () => reject(opts.signal.reason));
    }),
    imageinfo: everythingOnCommons,
  });
  const started = Date.now();
  const article = await fetchArticle('Main');
  assert.ok(requested.includes('pageimages'));
  assert.deepEqual(article.borrowed, []);
  assert.equal(article.sections.flatMap((s) => s.blocks).flatMap((b) => b.images ?? []).length, 1);
  assert.ok(Date.now() - started < 2000);
});

// (These timing tests use the normal 0.8 s limit: the first fetchArticle in
// this file, near the top, already used up the longer first-article limit.)

test('a bare article whose page images never answer borrows nothing, after about 0.8 s', async () => {
  pretendWikipedia({
    html: BARE_HTML,
    pageimages: (opts) => new Promise((resolve, reject) => {
      opts.signal.addEventListener('abort', () => reject(opts.signal.reason));
    }),
    imageinfo: everythingOnCommons,
  });
  const started = Date.now();
  const article = await fetchArticle('Main');
  const elapsed = Date.now() - started;
  assert.deepEqual(article.borrowed, []);
  assert.ok(elapsed >= 700 && elapsed < 2000, `took ${elapsed} ms`);
});

test('a bare article whose borrowed credits never answer borrows nothing, after about 0.8 s', async () => {
  const requested = pretendWikipedia({
    html: BARE_HTML,
    pageimages: async () => ({ pages: [pageWith('Squid', 'S.jpg'), pageWith('octopus', 'O.jpg')] }),
    // The borrowed pictures' credit request (the one asking for the big
    // 960 px picture) never answers, but rejects when the limit fires.
    imageinfo: (t, q, opts) => (q.get('iiurlwidth')
      ? new Promise((resolve, reject) => {
        opts.signal.addEventListener('abort', () => reject(opts.signal.reason));
      })
      : commons(t)),
  });
  const started = Date.now();
  const article = await fetchArticle('Main');
  const elapsed = Date.now() - started;
  assert.ok(requested.includes('imageinfo'));
  assert.deepEqual(article.borrowed, []);
  assert.ok(elapsed >= 700 && elapsed < 2000, `took ${elapsed} ms`);
});

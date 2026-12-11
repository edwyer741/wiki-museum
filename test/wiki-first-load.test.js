// The first article of a visit gets a longer borrowing limit (1.6 s instead
// of 0.8 s). This lives in its own file so the module starts fresh: the
// very first fetchArticle call here really is the first article.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { fetchArticle } from '../src/wiki.js';

globalThis.DOMParser = DOMParser;
globalThis.Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };

const BARE_HTML = '<div class="mw-parser-output"><p>The <a href="/wiki/Squid">squid</a> swims here.</p></div>';

// A pretend Wikipedia whose page-image answer takes about a second
// (or gives up early if the time limit fires first).
function slowPageImages(ms) {
  globalThis.fetch = async (url, opts = {}) => {
    const q = new URL(url).searchParams;
    let body;
    if (q.get('action') === 'parse') body = { parse: { title: 'Main', text: BARE_HTML } };
    else if (q.get('prop') === 'pageimages') {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        opts.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(opts.signal.reason); });
      });
      body = { query: { pages: [{ title: 'Squid', pageimage: 'Squid.jpg', thumbnail: { source: 'https://small/Squid.jpg', width: 250, height: 200 } }] } };
    } else {
      body = { query: { pages: q.get('titles').split('|').map((title) => ({ title, imagerepository: 'shared', imageinfo: [{ extmetadata: { Artist: { value: '<html><body>Ann</body></html>' } } }] })) } };
    }
    return { ok: true, json: async () => body };
  };
}

test('the first article waits longer for borrowed pictures; later ones do not', async () => {
  slowPageImages(1000);
  const first = await fetchArticle('Main');
  assert.deepEqual(first.borrowed.map((b) => b.file), ['File:Squid.jpg']);
  const second = await fetchArticle('Main');
  assert.deepEqual(second.borrowed, []);
});

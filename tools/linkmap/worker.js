// A helper thread: pulls door links out of batches of articles and writes
// them to its own file, one article per line: title, then its links.
import { parentPort, workerData } from 'node:worker_threads';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { extractLinks } from './wikitext.js';
import { decodeXml } from './scan.js';

const out = createWriteStream(workerData.file);

parentPort.on('message', async (msg) => {
  if (msg === 'end') {
    out.end();
    await once(out, 'finish');
    parentPort.postMessage('ended');
    return;
  }
  let chunk = '';
  for (const { title, text } of msg) {
    const links = extractLinks(decodeXml(text), title);
    if (links.length) chunk += `${title}\t${links.join('\t')}\n`;
  }
  if (!out.write(chunk)) await once(out, 'drain');
  parentPort.postMessage('done');
});

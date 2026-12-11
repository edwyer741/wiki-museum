import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paintPicture } from '../src/picture-paint.js';

// A stand-in 2D context that records what was drawn, in order.
function fakeContext() {
  const calls = [];
  return {
    calls,
    set fillStyle(v) { calls.push(['fillStyle', v]); },
    fillRect: (...a) => calls.push(['fillRect', ...a]),
    drawImage: (...a) => calls.push(['drawImage', ...a]),
  };
}

test('a picture is painted on white first, so transparent parts show white as on Wikipedia', () => {
  const ctx = fakeContext();
  const img = {};
  paintPicture(ctx, img, 40, 30);
  assert.deepEqual(ctx.calls, [
    ['fillStyle', '#ffffff'],
    ['fillRect', 0, 0, 40, 30],
    ['drawImage', img, 0, 0, 40, 30],
  ]);
});

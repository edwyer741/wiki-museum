import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const FILES = [
  'music.m4a',
  'step-1.mp3', 'step-2.mp3', 'step-3.mp3', 'step-4.mp3', 'step-5.mp3', 'step-6.mp3',
  'door.mp3', 'reader-open.mp3', 'reader-close.mp3', 'finish.mp3', 'click.mp3', 'hum.wav',
];

test('every sound file is there and not empty', () => {
  for (const name of FILES) assert.ok(statSync(`public/sound/${name}`).size > 0, name);
});

test('the credits name every file and the music licence', () => {
  const credits = readFileSync('public/sound/CREDITS.txt', 'utf8');
  for (const name of FILES) assert.ok(credits.includes(name), name);
  for (const words of ['Kevin MacLeod', 'CC BY 4.0', 'Kenney', 'CC0']) assert.ok(credits.includes(words), words);
});

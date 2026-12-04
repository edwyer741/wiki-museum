// Reads and writes big Uint32Arrays as raw files, in pieces (Node can't
// read or write more than 2 GB in one call).
import { openSync, readSync, writeSync, closeSync, fstatSync } from 'node:fs';

const PIECE = 1 << 28; // bytes per read/write

export function writeU32(file, arr) {
  const fd = openSync(file, 'w');
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  for (let i = 0; i < bytes.length; i += PIECE) writeSync(fd, bytes, i, Math.min(PIECE, bytes.length - i));
  closeSync(fd);
}

export function readU32(file) {
  const fd = openSync(file, 'r');
  const size = fstatSync(fd).size;
  const arr = new Uint32Array(size / 4);
  const bytes = new Uint8Array(arr.buffer);
  for (let i = 0; i < size; i += PIECE) readSync(fd, bytes, i, Math.min(PIECE, size - i), i);
  closeSync(fd);
  return arr;
}

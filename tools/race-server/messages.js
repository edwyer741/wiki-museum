// Checks for every message friends send to the host's PC. Nothing here trusts
// the sender: each type has a fixed set of fields, and anything else is dropped.
import { LEVELS } from './difficulty.js';

export const MAX_BODY = 2048;

const MAX_NAME = 20;
const MAX_TITLE = 255;
const MAX_TRIPS = 10000;
const MAX_BONUS = 1000;
const MAX_WAYPOINTS = 2000;
const TOKEN = /^[0-9a-f]{32}$/;
// Control and format characters (bidi overrides, zero-width) would let one name
// pass for another in other players' views.
const CONTROL = /[\p{Cc}\p{Cf}]/gu;

export function cleanName(text) {
  if (typeof text !== 'string') return null;
  const name = Array.from(text.replace(CONTROL, '').trim()).slice(0, MAX_NAME).join('').trim();
  return name === '' ? null : name;
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
// Lone surrogates (\p{Cs}) are refused: no real title has one, and JSON writes each as six bytes.
const isTitle = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_TITLE && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v);
const isToken = (v) => typeof v === 'string' && TOKEN.test(v);

const fail = (error) => ({ ok: false, error });
const pass = (value) => ({ ok: true, value });

function checkRace(race) {
  if (!isObject(race)) return null;
  const { start, goal, trips, routes, level, w } = race;
  if (!isTitle(start) || !isTitle(goal)) return null;
  if (!isWhole(trips, 0, MAX_TRIPS) || !isWhole(routes, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (level !== null && !LEVELS.includes(level)) return null;
  if (typeof w !== 'string' || w.length > MAX_WAYPOINTS) return null;
  return { start, goal, trips, routes, level, w };
}

// Each checker returns the cleaned value, or null when the body is not valid.
const CHECKS = {
  join: (b) => { const name = cleanName(b.name); return name === null ? null : { name }; },
  'host-join': (b) => { const name = cleanName(b.name); return name === null ? null : { name }; },
  enter: (b) => (isToken(b.token) && isTitle(b.title) && isWhole(b.trips, 0, MAX_TRIPS)
    ? { token: b.token, title: b.title, trips: b.trips } : null),
  bonus: (b) => (isToken(b.token) && isWhole(b.count, 0, MAX_BONUS) ? { token: b.token, count: b.count } : null),
  finish: (b) => (isToken(b.token) && isWhole(b.trips, 0, MAX_TRIPS) ? { token: b.token, trips: b.trips } : null),
  giveup: (b) => (isToken(b.token) && isTitle(b.at) && isWhole(b.trips, 0, MAX_TRIPS)
    ? { token: b.token, at: b.at, trips: b.trips } : null),
  leave: (b) => (isToken(b.token) ? { token: b.token } : null),
  publish: (b) => { const race = checkRace(b.race); return race === null ? null : { race }; },
  start: () => ({}),
  remove: (b) => (isWhole(b.id, 0, Number.MAX_SAFE_INTEGER) ? { id: b.id } : null),
};

export function checkMessage(type, body) {
  if (typeof type !== 'string' || !Object.hasOwn(CHECKS, type)) return fail('unknown message type');
  if (!isObject(body)) return fail('body must be an object');
  const value = CHECKS[type](body);
  return value === null ? fail(`bad ${type} message`) : pass(value);
}

const httpError = (status, message) => Object.assign(new Error(message), { status });

// Too large: answers 413 at once and drops the rest of the body unread (kept
// flowing, never stored). The socket stays open so the caller can still reply;
// the caller should reply with "Connection: close".
export function readJson(req) {
  return new Promise((resolve, reject) => {
    let chunks = [];
    let size = 0;
    let done = false;
    const finish = (fn, arg) => { if (!done) { done = true; fn(arg); } };
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        chunks = [];
        finish(reject, httpError(413, 'body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      let data;
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return finish(reject, httpError(400, 'bad JSON')); }
      if (!isObject(data)) return finish(reject, httpError(400, 'body must be an object'));
      finish(resolve, data);
    });
    req.on('error', (err) => finish(reject, httpError(400, err.message)));
  });
}

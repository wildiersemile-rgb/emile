// All personal data lives in one document in IndexedDB on this device.
import { ymd } from './lib.js';

const EMPTY = () => ({
  version: 1,
  activities: [],
  courses: [],
  questions: [],
  sessions: [],
  plan: [],
  ratings: {},
  settings: { quizLength: 10, lastBackup: null, briefingRead: null, goals: { run: 1, gym: 2 }, created: ymd() },
});
export let state = EMPTY();

let dbp;
const db = () => (dbp ??= new Promise((ok, fail) => {
  const r = indexedDB.open('emile', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
}));

export async function load() {
  const d = await db();
  const saved = await new Promise((ok, fail) => {
    const r = d.transaction('kv').objectStore('kv').get('state');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
  if (saved) state = normalise(saved);
  // Ask the browser not to clear this data when space is short.
  navigator.storage?.persist?.().catch(() => {});
}

export async function save() {
  const d = await db();
  await new Promise((ok, fail) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(JSON.parse(JSON.stringify(state)), 'state');
    t.oncomplete = ok;
    t.onerror = t.onabort = () => fail(t.error);
  });
}

function normalise(s) {
  const e = EMPTY();
  return { ...e, ...s, settings: { ...e.settings, ...s.settings } };
}

export const exportBackup = () => JSON.stringify({ app: 'emile', exportedAt: new Date().toISOString(), state }, null, 1);

export function readBackup(text) {
  const b = JSON.parse(text);
  const s = b?.state;
  if (b?.app !== 'emile' || !s || !['activities', 'courses', 'questions', 'sessions'].every((k) => Array.isArray(s[k])))
    throw new Error('not a backup');
  return normalise(s);
}
export async function restore(s) { state = s; await save(); }

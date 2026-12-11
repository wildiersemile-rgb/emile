// Reads activity files on the device: Garmin .fit (or the .zip around it), Garmin .csv, Strava .csv.
import { ymd, round } from './lib.js';

const CATEGORY = ['Bench press', 'Calf raise', 'Cardio', 'Carry', 'Chop', 'Core', 'Crunch', 'Curl', 'Deadlift', 'Flye',
  'Hip raise', 'Hip stability', 'Hip swing', 'Hyperextension', 'Lateral raise', 'Leg curl', 'Leg raise', 'Lunge',
  'Olympic lift', 'Plank', 'Plyo', 'Pull-up', 'Push-up', 'Row', 'Shoulder press', 'Shoulder stability', 'Shrug',
  'Sit-up', 'Squat', 'Total body', 'Triceps extension', 'Warm-up'];

const NOTHING = 'No tennis, golf, padel, running or strength activity was found in this file.';

export async function readActivityFile(file) {
  return readBytes(file.name.toLowerCase(), new Uint8Array(await file.arrayBuffer()));
}

async function readBytes(name, bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const out = [];
    for (const f of await unzip(bytes)) out.push(...await readBytes(f.name.toLowerCase(), f.bytes));
    if (!out.length) throw new Error(NOTHING);
    return out;
  }
  if (name.endsWith('.fit')) return readFit(bytes);
  if (name.endsWith('.csv')) return readCsv(new TextDecoder().decode(bytes));
  throw new Error('Choose a .fit, .zip or .csv file.');
}

async function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This zip file is damaged.');
  const files = [];
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!/(\.fit|(^|\/)activities[^/]*\.csv)$/i.test(name)) continue;
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    const data = b.subarray(start, start + size);
    const bytes = method === 0 ? data
      : new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    files.push({ name, bytes });
  }
  return files;
}

// --- Garmin FIT -----------------------------------------------------------
const SIZE = { 0: 1, 1: 1, 2: 1, 0x83: 2, 0x84: 2, 0x85: 4, 0x86: 4, 7: 1, 0x88: 4, 0x89: 8, 0x0a: 1, 0x8b: 2, 0x8c: 4, 0x0d: 1 };
const INVALID = { 0: 0xff, 2: 0xff, 0x84: 0xffff, 0x86: 0xffffffff, 0x8c: 0, 0x8b: 0, 0x0a: 0 };

function field(v, at, size, type, le) {
  if (type === 7) {
    const raw = new Uint8Array(v.buffer, v.byteOffset + at, size);
    const end = raw.indexOf(0);
    return new TextDecoder().decode(end < 0 ? raw : raw.subarray(0, end));
  }
  const n = SIZE[type] ?? 1, out = [];
  for (let i = at; i + n <= at + size; i += n) {
    const x = n === 1 ? v.getUint8(i) : n === 2 ? v.getUint16(i, le) : n === 4 ? v.getUint32(i, le) : null;
    out.push(x === INVALID[type] ? null : x);
  }
  return out.length > 1 ? out : out[0];
}

export function readFit(b) {
  const bad = () => new Error('This .fit file could not be read.');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 14 || new TextDecoder().decode(b.subarray(8, 12)) !== '.FIT') throw bad();
  const defs = {}, sessions = [], sets = [], titles = [];
  let p = v.getUint8(0);
  const end = p + v.getUint32(4, true);
  if (end > b.length) throw bad();
  while (p < end) {
    const h = v.getUint8(p++);
    const compressed = h & 0x80;
    if (!compressed && h & 0x40) {
      const le = v.getUint8(p + 1) === 0, d = { le, num: v.getUint16(p + 2, le), fields: [], dev: 0 };
      const n = v.getUint8(p + 4);
      p += 5;
      for (let i = 0; i < n; i++, p += 3) d.fields.push([v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2)]);
      if (h & 0x20) { const k = v.getUint8(p++); for (let i = 0; i < k; i++, p += 3) d.dev += v.getUint8(p + 1); }
      defs[h & 15] = d;
      continue;
    }
    const d = defs[compressed ? (h >> 5) & 3 : h & 15];
    if (!d) throw bad();
    const keep = d.num === 18 ? sessions : d.num === 225 ? sets : d.num === 264 ? titles : null;
    const m = {};
    for (const [num, size, type] of d.fields) { if (keep) m[num] = field(v, p, size, type, d.le); p += size; }
    p += d.dev;
    keep?.push(m);
  }

  const out = [];
  for (const s of sessions) {
    const sport = fitSport(s[5], s[6]);
    if (!sport || s[2] == null) continue;
    const a = base(sport, new Date((s[2] + 631065600) * 1000), 'Garmin file');
    a.duration = Math.round((s[8] ?? s[7] ?? 0) / 1000) || null;
    if (sport === 'run' && s[9]) a.distance = round(s[9] / 1e5, 2);
    if (sport === 'gym') a.exercises = fitSets(sets, titles);
    out.push(a);
  }
  if (!out.length) throw new Error(NOTHING);
  return out;
}

function fitSport(sport, sub) {
  if (sport === 1) return 'run';
  if (sport === 8) return 'tennis';
  if (sport === 25) return 'golf';
  if (sub === 85) return 'padel';
  if (sub === 20) return 'gym';
  return null;
}

function fitSets(sets, titles) {
  const list = [];
  const first = (x) => (Array.isArray(x) ? x.find((y) => y != null) : x);
  for (const s of sets) {
    if (s[5] !== 1) continue; // 0 is a rest period
    const cat = first(s[7]), sub = first(s[8]);
    const title = titles.find((t) => t[0] === cat && t[1] === sub)?.[2];
    const name = title || CATEGORY[cat] || 'Unnamed exercise';
    let ex = list.find((x) => x.name === name);
    if (!ex) list.push((ex = { name, sets: [] }));
    ex.sets.push({ reps: s[3] ?? null, weight: s[4] == null ? null : round(s[4] / 16, 2) });
  }
  return list;
}

// --- CSV ------------------------------------------------------------------
export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const head = text.split('\n', 1)[0];
  const sep = head.split(';').length > head.split(',').length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

const seconds = (t) => {
  t = String(t ?? '').trim();
  if (!t.includes(':')) return Math.round(Number(t.replace(',', '.'))) || null;
  return Math.round(t.split(':').reduce((s, x) => s * 60 + (Number(x.replace(',', '.')) || 0), 0)) || null;
};

export function readCsv(text) {
  const [head, ...rows] = parseCsv(text);
  const keys = (head ?? []).map((h) => h.trim().toLowerCase());
  const col = (...names) => names.map((n) => keys.indexOf(n)).find((i) => i >= 0) ?? -1;
  const type = col('activity type', 'activiteittype', 'type activiteit', "type d'activité");
  const date = col('activity date', 'date', 'datum');
  const dist = col('distance', 'afstand');
  const time = col('moving time', 'time', 'tijd', 'elapsed time', 'temps', 'durée');
  if (type < 0 || date < 0) throw new Error('The columns were not recognised. Use the activities CSV from Garmin Connect or Strava.');
  const strava = keys.includes('activity date');
  const out = [];
  for (const r of rows) {
    const sport = csvSport(r[type] ?? '');
    const when = strava ? new Date(`${r[date]} UTC`) : new Date((r[date] ?? '').trim().replace(' ', 'T'));
    if (!sport || isNaN(when)) continue;
    const a = base(sport, when, strava ? 'Strava file' : 'Garmin file');
    a.duration = time < 0 ? null : seconds(r[time]);
    if (sport === 'run') {
      const km = Number((r[dist] ?? '').replace(',', '.')); // "10,02" and "10.02" both mean ten kilometres
      a.distance = km > 0 ? round(km, 2) : null;
    }
    out.push(a);
  }
  if (!out.length) throw new Error(NOTHING);
  return out;
}

function csvSport(t) {
  t = t.toLowerCase();
  if (/padel/.test(t)) return 'padel';
  if (/tennis/.test(t) && !/table|tafel/.test(t)) return 'tennis';
  if (/golf/.test(t) && !/disc/.test(t)) return 'golf';
  if (/strength|weight|kracht|musculation/.test(t)) return 'gym';
  if (/\brun|hardlopen|loop(band|en)|trailrun|course à pied/.test(t)) return 'run';
  return null;
}

// A watch cannot tell a match from a practice, so these come in as practice and can be edited.
const KIND = { tennis: 'practice', padel: 'practice', golf: 'practice', run: 'run', gym: 'workout' };
function base(sport, start, source) {
  const a = { sport, kind: KIND[sport], date: ymd(start), start: start.getTime(), source };
  if (sport === 'gym') a.exercises = [];
  return a;
}

/** The same activity if it is already in the log, imported or typed in by hand. */
export const findSame = (a, list) => list.find((b) => {
  if (a.sport !== b.sport || a.date !== b.date) return false;
  if (a.start && b.start) return Math.abs(a.start - b.start) < 120000;
  if (a.distance && b.distance) return Math.abs(a.distance - b.distance) < 0.3;
  if (a.duration && b.duration) return Math.abs(a.duration - b.duration) < 600;
  return true;
});

// Small helpers shared by every screen.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const part = (v) =>
  v instanceof Raw ? v.s
  : Array.isArray(v) ? v.map(part).join('')
  : v === false || v === null || v === undefined ? ''
  : esc(v);

/** Tagged template. Every value is escaped unless it is itself html`...`. */
export const html = (strings, ...values) =>
  new Raw(strings.reduce((out, s, i) => out + part(values[i - 1]) + s));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Dates are stored as local 'YYYY-MM-DD' strings.
export const ymd = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
/** Monday of the week that contains the date. */
export const weekStart = (s) => addDays(s, -((parseYmd(s).getDay() + 6) % 7));
const fmt = (s, o) => parseYmd(s).toLocaleDateString('en-GB', o);
export const shortDate = (s) => fmt(s, { day: 'numeric', month: 'short' });
export const longDate = (s) => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
export const fullDate = (s) => fmt(s, { day: 'numeric', month: 'short', year: 'numeric' });
export const relDate = (s) => {
  const n = daysBetween(s, ymd());
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : s.slice(0, 4) === ymd().slice(0, 4) ? shortDate(s) : fullDate(s);
};

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** Reads "7,5" as well as "7.5". Returns null when empty or invalid. */
export const num = (v) => {
  const t = String(v ?? '').trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const round = (n, d = 1) => Number(n.toFixed(d));
export const clock = (sec) => {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
export const mins = (sec) => {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};
export const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

let toastTimer;
export const toast = (msg) => {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
};
export const go = (hash, replace) => {
  if (replace) location.replace(hash);
  else location.hash = hash;
};

const P = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  sports: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6c3.2 3.2 3.2 8.8 0 12M18 6c-3.2 3.2-3.2 8.8 0 12"/>',
  study: '<path d="M12 6.5C10 5 7 4.500 4 5v13c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V19.500"/>',
  news: '<path d="M4 5h13v13a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zM17 9h3v9a1.500 1.500 0 0 1-3 0M7.500 9h6M7.500 12.500h6M7.500 16h4"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  out: '<path d="M8 16L17 7M9.500 7H17v7.500"/>',
};
export const icon = (name) =>
  new Raw(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name]}</svg>`);

/** Header for screens below the top level. */
export const subHeader = (title, backHref) => html`
  <header class="sub"><a class="iconbtn" href="${backHref}" aria-label="Back">${icon('back')}</a><h1>${title}</h1></header>`;

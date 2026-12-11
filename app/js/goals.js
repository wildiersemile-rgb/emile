// Weekly training goals with streaks, and the two ratings that are typed in by hand.
import { html, ymd, addDays, weekStart, shortDate, fullDate, plural, num, icon, subHeader, toast, go } from './lib.js';
import { state, save } from './store.js';
import { line, wireCharts } from './charts.js';

const NAMES = { run: ['run', 'Run'], gym: ['gym session', 'Gym'], tennis: ['tennis session', 'Tennis'], padel: ['padel session', 'Padel'], golf: ['golf session', 'Golf'] };
export const goals = () => Object.entries(state.settings.goals).filter(([, n]) => n > 0);
const count = (sport, monday) => state.activities.filter((a) => a.sport === sport && a.date >= monday && a.date < addDays(monday, 7)).length;
const met = (monday, list) => list.length > 0 && list.every(([sport, n]) => count(sport, monday) >= n);

/** Weeks in a row in which the goals were reached. The current week counts once it is reached and never breaks the streak early. */
export function goalStreak(list = goals()) {
  let w = weekStart(ymd()), n = 0;
  if (!met(w, list)) w = addDays(w, -7);
  while (met(w, list)) { n++; w = addDays(w, -7); }
  return n;
}
function bestStreak(list) {
  const first = state.activities.reduce((m, a) => (a.date < m ? a.date : m), ymd());
  let best = 0, run = 0;
  for (let w = weekStart(first); w <= ymd(); w = addDays(w, 7)) { run = met(w, list) ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/** Short line for the home screen. */
export function goalLine() {
  const list = goals(), now = weekStart(ymd());
  if (!list.length) return '';
  if (met(now, list)) return `Weekly goal reached, ${plural(goalStreak(list), 'week')} in a row`;
  return `To go this week: ${list.map(([s, n]) => [s, n - count(s, now)]).filter(([, n]) => n > 0).map(([s, n]) => plural(n, NAMES[s][0])).join(' and ')}`;
}

export function goalCard() {
  const list = goals(), now = weekStart(ymd());
  if (!list.length) return html`<a class="row link" href="#/goals"><div><b>Set a weekly goal</b><span>Build a streak</span></div>${icon('next')}</a>`;
  const streak = goalStreak(list), best = bestStreak(list), done = met(now, list);
  return html`<section class="goal">
    <header><h2>${done ? 'Weekly goal reached' : 'Weekly goal'}</h2><a href="#/goals">Edit</a></header>
    ${list.map(([s, n]) => {
      const have = count(s, now);
      return html`<div class="goalrow"><span>${NAMES[s][1]}</span><div class="pips" role="img" aria-label="${have} of ${n} done">${Array.from({ length: n }, (_, i) => html`<i class="${i < have ? 'on' : ''}"></i>`)}</div><b>${have} of ${n}</b></div>`;
    })}
    <div class="streak"><b>${plural(streak, 'week')} in a row</b><span>Best: ${best}</span></div>
    <ol class="past" aria-label="Last eight weeks">${Array.from({ length: 8 }, (_, i) => addDays(now, -7 * (7 - i))).map((w) => {
      const ok = met(w, list);
      return html`<li class="${ok ? 'on' : ''} ${w === now ? 'now' : ''}" role="img" aria-label="Week of ${shortDate(w)}: ${ok ? 'goal reached' : w === now ? 'in progress' : 'goal not reached'}">${ok && icon('check')}</li>`;
    })}</ol>
  </section>`;
}

/** Goal and streak for one sport, shown on that sport's own page. */
export function sportGoal(sport) {
  const n = state.settings.goals[sport];
  if (!n) return null;
  return { text: `${count(sport, weekStart(ymd()))} of ${n}`, streak: goalStreak([[sport, n]]) };
}

export function goalsView() {
  return {
    tab: 'sports',
    body: html`
      ${subHeader('Weekly goals', '#/sports')}
      <p>Your streak grows every week, Monday to Sunday, in which you reach all goals. Choose 0 for no goal.</p>
      <form class="goals">${Object.entries(NAMES).map(([k, [, name]]) => html`<label class="goalset">${name}
        <select name="${k}">${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => html`<option ${n === (state.settings.goals[k] ?? 0) && 'selected'}>${n}</option>`)}</select></label>`)}
        <button class="btn wide">Save goals</button></form>`,
    mount(root) {
      root.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        state.settings.goals = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, Number(v)]));
        await save();
        toast('Goals saved');
        go('#/sports', true);
      });
    },
  };
}

// --- Tennis points and golf handicap --------------------------------------
export const RATINGS = {
  tennis: { title: 'Ranking', field: 'Points', format: (v) => `${v} points`, help: 'Your Belgian tennis ranking.', chart: 'Ranking in points' },
  golf: { title: 'Handicap', field: 'Handicap', format: (v) => v.toFixed(1), help: 'Update it after each change, so you can follow your progress.', chart: 'Handicap, lowest at the top', lowerIsBetter: true },
};
const entries = (k) => [...(state.ratings[k] ?? [])].sort((a, b) => a.date.localeCompare(b.date));

export function ratingRow(k) {
  const r = RATINGS[k], last = entries(k).at(-1);
  return html`<a class="row rating" href="#/rating/${k}"><div><b>${r.title}</b><span>${last ? `Since ${fullDate(last.date)}` : 'Not filled in yet'}</span></div><strong>${last ? r.format(last.value) : 'Add'}</strong></a>`;
}

export function ratingView({ arg }) {
  const r = RATINGS[arg], list = entries(arg);
  if (!r) return { redirect: '#/sports' };
  return {
    tab: 'sports',
    body: html`
      ${subHeader(r.title, `#/sports/${arg}`)}
      <p>${r.help}</p>
      <form><label class="field">${r.field}<input name="value" inputmode="decimal" autocomplete="off"></label>
        <label class="field">From<input name="date" type="date" value="${ymd()}" max="${ymd()}"></label>
        <small class="error" data-error></small><button class="btn wide">Save</button></form>
      ${list.length > 1 && line({ title: r.chart, xName: 'Date', yName: r.field, lowerIsBetter: r.lowerIsBetter, tick: (v) => v.toFixed(arg === 'golf' ? 1 : 0), format: r.format,
        points: list.slice(-12).map((x) => ({ label: shortDate(x.date), full: fullDate(x.date), value: x.value })) })}
      ${list.length > 0 && html`<h2>History</h2><ul class="list">${[...list].reverse().map((x) => html`<li class="row"><div><b>${r.format(x.value)}</b><span>${fullDate(x.date)}</span></div>
        <button class="iconbtn" data-rm="${x.date}" aria-label="Remove ${r.format(x.value)}">${icon('close')}</button></li>`)}</ul>`}`,
    mount(root, rerender) {
      wireCharts(root);
      root.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const value = num(e.target.elements.value.value), date = e.target.elements.date.value;
        if (value === null || !date) { root.querySelector('[data-error]').textContent = 'Enter a number and a date.'; return; }
        state.ratings[arg] = [...(state.ratings[arg] ?? []).filter((x) => x.date !== date), { date, value }];
        await save();
        toast(`${r.title} saved`);
        rerender();
      });
      root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-rm]');
        if (!b) return;
        state.ratings[arg] = state.ratings[arg].filter((x) => x.date !== b.dataset.rm);
        await save();
        rerender();
      });
    },
  };
}

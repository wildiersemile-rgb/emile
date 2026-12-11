import { html, uid, ymd, addDays, weekStart, shortDate, fullDate, relDate, longDate, plural, num, round, clock, mins, icon, subHeader, toast, go } from './lib.js';
import { state, save } from './store.js';
import { bars, line, wireCharts } from './charts.js';
import { goalCard, sportGoal, ratingRow } from './goals.js';
import { readActivityFile, findSame } from './importers.js';

export const SPORTS = {
  tennis: { name: 'Tennis', kinds: { match: 'Match', practice: 'Practice' } },
  run: { name: 'Running', kinds: { run: 'Run' } },
  gym: { name: 'Gym', kinds: { workout: 'Workout' } },
  padel: { name: 'Padel', kinds: { match: 'Match', practice: 'Practice' } },
  golf: { name: 'Golf', kinds: { round: 'Round', practice: 'Practice' } },
};
const byNewest = (a, b) => b.date.localeCompare(a.date) || (b.start ?? b.created ?? 0) - (a.start ?? a.created ?? 0);
const of = (sport) => state.activities.filter((a) => sport === 'all' || a.sport === sport).sort(byNewest);
export const weekCount = () => state.activities.filter((a) => a.date >= weekStart(ymd()) && a.date <= ymd()).length;
export const lastActivity = () => of('all')[0];
export const describe = (a) =>
  a.sport === 'run' ? 'Run' : a.sport === 'gym' ? 'Gym workout' : `${SPORTS[a.sport].name} ${SPORTS[a.sport].kinds[a.kind].toLowerCase()}`;

// --- Numbers ---------------------------------------------------------------
function weeks(list, n = 12) {
  const start = addDays(weekStart(ymd()), -7 * (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const a = addDays(start, 7 * i), b = addDays(a, 7);
    return { label: shortDate(a), full: `Week of ${shortDate(a)}`, items: list.filter((x) => x.date >= a && x.date < b) };
  });
}
/** Weeks in a row with at least one session. A still-empty current week does not break it. */
function streak(list) {
  const has = new Set(list.map((a) => weekStart(a.date)));
  let w = weekStart(ymd()), n = 0;
  if (!has.has(w)) w = addDays(w, -7);
  while (has.has(w)) { n++; w = addDays(w, -7); }
  return n;
}
const tile = (label, value, note) => html`<div class="tile"><span>${label}</span><b>${value}</b>${note && html`<small>${note}</small>`}</div>`;
const inWeek = (list) => list.filter((a) => a.date >= weekStart(ymd()));
const inMonth = (list) => list.filter((a) => a.date.startsWith(ymd().slice(0, 7)));
const pace = (a) => a.duration / a.distance;
const paceText = (s) => `${clock(s)} /km`;

const weeklyChart = (list, one) => bars({
  title: 'Sessions per week', xName: 'Week', yName: 'Sessions', whole: true,
  points: weeks(list).map((w) => ({ label: w.label, full: w.full, value: w.items.length })),
  format: (v) => plural(v, one),
});

function overview(list) {
  const monday = weekStart(ymd());
  const recent = weeks(list, 4).reduce((s, w) => s + w.items.length, 0) / 4;
  return html`
    <div class="week">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => {
      const date = addDays(monday, i), n = list.filter((a) => a.date === date).length;
      return html`<div class="${n ? 'done' : ''} ${date === ymd() ? 'today' : ''}" role="img" aria-label="${longDate(date)}: ${plural(n, 'session')}"><span>${d}</span><i>${n || ''}</i></div>`;
    })}</div>
    <div class="tiles">
      ${tile('This week', inWeek(list).length)}
      ${tile('Weekly average', round(recent), 'last 4 weeks')}
      ${tile('This month', inMonth(list).length)}
    </div>
    ${goalCard()}
    ${weeklyChart(list, 'session')}`;
}

function racket(list, sport) {
  const m = list.filter((a) => a.kind === 'match' && a.result), won = m.filter((a) => a.result === 'W').length;
  return html`
    ${m.length > 0 && html`<section class="record">
      <div class="hero"><b>${Math.round((won / m.length) * 100)}%</b><span>win rate, ${won} won and ${m.length - won} lost</span></div>
      <div class="form"><span>Recent form, newest right</span><ol>${m.slice(0, 6).reverse().map((a) => html`<li class="${a.result}">${a.result}</li>`)}</ol></div>
    </section>`}
    ${sport === 'tennis' && ratingRow('tennis')}
    <div class="tiles two">
      ${tile('Matches this month', inMonth(list).filter((a) => a.kind === 'match').length)}
      ${tile('Practice this month', inMonth(list).filter((a) => a.kind === 'practice').length)}
    </div>
    ${weeklyChart(list, 'session')}`;
}

/** Goal tiles for a sport with a weekly goal, or its plain week streak without one. */
function goalTiles(list, sport) {
  const g = sportGoal(sport);
  return g ? html`${tile('Weekly goal', g.text)}${tile('Goal streak', plural(g.streak, 'week'))}`
    : html`${tile('This week', inWeek(list).length)}${tile('Streak', plural(streak(list), 'week'))}`;
}

function running(list) {
  const km = (l) => round(l.reduce((s, a) => s + (a.distance ?? 0), 0));
  const timed = list.filter((a) => a.distance && a.duration);
  return html`
    <div class="tiles">${goalTiles(list, 'run')}${tile('Longest', `${round(Math.max(0, ...list.map((a) => a.distance ?? 0)))} km`)}</div>
    <div class="tiles two joined">
      ${tile('This week', `${km(inWeek(list))} km`, plural(inWeek(list).length, 'run'))}
      ${tile('This month', `${km(inMonth(list))} km`, plural(inMonth(list).length, 'run'))}
    </div>
    ${weeklyChart(list, 'run')}
    ${timed.length > 1 && line({
      title: 'Pace, higher is faster', xName: 'Run', yName: 'Pace', lowerIsBetter: true, tick: clock, format: paceText,
      points: timed.slice(0, 12).reverse().map((a) => ({ label: shortDate(a.date), full: `${shortDate(a.date)}, ${a.distance} km`, value: pace(a) })),
    })}`;
}

let exercisePick = null;
const topWeight = (a, name) => Math.max(0, ...(a.exercises ?? []).filter((e) => e.name === name).flatMap((e) => e.sets.map((s) => s.weight ?? 0)));
function gym(list) {
  const counts = {};
  for (const a of list) for (const n of new Set((a.exercises ?? []).map((e) => e.name))) if (topWeight(a, n)) counts[n] = (counts[n] ?? 0) + 1;
  const names = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  const pick = names.includes(exercisePick) ? exercisePick : names[0];
  const lifts = pick ? list.filter((a) => topWeight(a, pick)).slice(0, 12).reverse() : [];
  return html`
    <div class="tiles">
      ${goalTiles(list, 'gym')}
      ${tile('This month', inMonth(list).length)}
    </div>
    ${weeklyChart(list, 'workout')}
    ${pick && html`
      <label class="field">Exercise<select data-exercise>${names.map((n) => html`<option ${n === pick && 'selected'}>${n}</option>`)}</select></label>
      ${lifts.length > 1
        ? line({ title: 'Heaviest set', xName: 'Workout', yName: 'Weight', tick: (v) => round(v), format: (v) => `${round(v, 2)} kg`,
            points: lifts.map((a) => ({ label: shortDate(a.date), value: topWeight(a, pick) })) })
        : html`<p class="quiet">${pick}: ${topWeight(lifts[0], pick)} kg. Log it once more to see a trend.</p>`}`}`;
}

function golf(list) {
  const full = list.filter((a) => a.kind === 'round' && a.holes === 18 && a.strokes);
  return html`
    ${ratingRow('golf')}
    <div class="tiles">
      ${tile('Rounds', list.filter((a) => a.kind === 'round').length)}
      ${tile('Practice', list.filter((a) => a.kind === 'practice').length)}
      ${tile('Best 18 holes', full.length ? Math.min(...full.map((a) => a.strokes)) : '–')}
    </div>
    ${weeklyChart(list, 'session')}
    ${full.length > 1 && line({
      title: '18-hole score, higher is better', xName: 'Round', yName: 'Strokes', lowerIsBetter: true, tick: (v) => Math.round(v), format: (v) => `${v} strokes`,
      points: full.slice(0, 12).reverse().map((a) => ({ label: shortDate(a.date), value: a.strokes })),
    })}`;
}

// --- Overview screen -------------------------------------------------------
const detail = (a) => {
  const bits = [];
  if (a.kind === 'match') bits.push(a.score);
  if (a.distance) bits.push(`${a.distance} km`);
  if (a.sport === 'run' && a.duration) bits.push(clock(a.duration));
  if (a.distance && a.duration) bits.push(paceText(pace(a)));
  if (a.strokes) bits.push(`${a.strokes} strokes, ${a.holes} holes`);
  if (a.sport === 'gym' && a.exercises?.length) bits.push(plural(a.exercises.length, 'exercise'));
  if (a.sport !== 'run' && a.duration) bits.push(mins(a.duration));
  return bits.filter(Boolean).join(' · ') || a.notes || '';
};
const row = (a) => html`
  <li><a class="row" href="#/activity/${a.id}">
    <div><b>${a.kind === 'match' && a.opponent ? `${SPORTS[a.sport].name} vs ${a.opponent}` : describe(a)}</b><span>${detail(a)}</span></div>
    <div class="end">${a.result && html`<em class="${a.result}">${a.result === 'W' ? 'Won' : 'Lost'}</em>`}<time>${relDate(a.date)}</time></div>
  </a></li>`;

const HISTORY = 15;
export function sportsView({ arg }) {
  const pick = SPORTS[arg] ? arg : 'all', list = of(pick);
  const body = { all: overview, run: running, gym, golf, tennis: racket, padel: racket }[pick];
  const logHref = `#/log${pick === 'all' ? '' : '/' + pick}`;
  return {
    tab: 'sports',
    body: html`
      <header class="top"><h1>Sports</h1><a class="btn small" href="${logHref}">${icon('plus')}Log</a></header>
      <nav class="chips" aria-label="Filter by sport">
        ${[['all', 'All'], ...Object.entries(SPORTS).map(([k, s]) => [k, s.name])].map(([k, n]) => html`<a href="#/sports/${k}" ${k === pick && html`aria-current="true"`} data-replace>${n}</a>`)}
      </nav>
      ${list.length ? html`${body(list, pick)}
        <h2>${pick === 'tennis' ? 'Match and practice history' : 'History'}</h2>
        <ul class="list" data-history>${list.slice(0, HISTORY).map(row)}</ul>
        ${list.length > HISTORY && html`<button class="btn ghost wide" data-more>Show all ${list.length}</button>`}`
      : html`<div class="empty"><h2>${pick === 'all' ? 'No activities yet' : `No ${SPORTS[pick].name.toLowerCase()} logged yet`}</h2>
          <p>Log your first session and your progress will build up here.</p>
          <a class="btn" href="${logHref}">Log ${pick === 'all' ? 'an activity' : SPORTS[pick].name.toLowerCase()}</a></div>
        ${pick === 'all' && goalCard()}${['tennis', 'golf'].includes(pick) && ratingRow(pick)}`}
      <a class="row link" href="#/connect"><div><b>Import from Garmin or Strava</b><span>See what works and how</span></div>${icon('next')}</a>`,
    mount(root, rerender) {
      wireCharts(root);
      root.querySelector('[data-exercise]')?.addEventListener('change', (e) => { exercisePick = e.target.value; rerender(); });
      root.querySelector('[data-more]')?.addEventListener('click', (e) => {
        root.querySelector('[data-history]').innerHTML = html`${list.map(row)}`;
        e.target.remove();
      });
      const on = root.querySelector('.chips [aria-current]');
      on.parentElement.scrollLeft = on.offsetLeft - 60;
    },
  };
}

// --- Log and edit ----------------------------------------------------------
// An unfinished log survives closing the app, e.g. halfway through a workout.
const DRAFT = 'emile-draft';
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT)); return SPORTS[d?.sport] ? d : null; } catch { return null; } };
const blankSet = () => ({ reps: '', weight: '' });
const blank = (sport) => ({ sport, kind: Object.keys(SPORTS[sport].kinds)[0], date: ymd(), holes: 18 });

function toForm(a) {
  const f = structuredClone(a);
  if (a.sport === 'run' && a.duration) { f.h = Math.floor(a.duration / 3600) || ''; f.m = Math.floor((a.duration % 3600) / 60); f.s = a.duration % 60; }
  else f.minutes = a.duration ? Math.round(a.duration / 60) : '';
  return f;
}

function fromForm(f) {
  const errors = {};
  const a = { id: f.id ?? uid(), created: f.created ?? Date.now(), sport: f.sport, kind: f.kind, date: f.date, notes: (f.notes ?? '').trim() };
  if (f.source) Object.assign(a, { source: f.source, start: f.start });
  if (!f.date) errors.date = 'Choose a date.';
  else if (f.date > ymd()) errors.date = 'This date is in the future.';
  if (f.sport === 'run') {
    a.distance = num(f.distance);
    a.duration = Math.round((num(f.h) ?? 0) * 3600 + (num(f.m) ?? 0) * 60 + (num(f.s) ?? 0)) || null;
    if (!a.distance) errors.distance = 'Enter the distance in kilometres.';
    if (!a.duration) errors.duration = 'Enter how long you ran.';
  } else {
    a.duration = num(f.minutes) ? Math.round(num(f.minutes) * 60) : null;
  }
  if (f.kind === 'match') {
    a.opponent = (f.opponent ?? '').trim(); a.score = (f.score ?? '').trim(); a.result = f.result ?? null;
    if (f.sport === 'tennis') {
      if (!a.opponent) errors.opponent = 'Enter who you played.';
      if (!a.score) errors.score = 'Enter the score, for example 6-4 3-6 7-5.';
      if (!a.result) errors.result = 'Choose won or lost.';
    }
  }
  if (f.kind === 'round') { a.strokes = num(f.strokes); a.holes = Number(f.holes) || 18; }
  if (f.sport === 'gym') {
    const all = f.exercises.map((e) => ({
      name: e.name.trim(),
      sets: e.sets.map((s) => ({ reps: num(s.reps), weight: num(s.weight) })).filter((s) => s.reps != null || s.weight != null),
    }));
    if (all.some((e) => !e.name && e.sets.length)) errors.exercises = 'Give every exercise a name.';
    a.exercises = all.filter((e) => e.name);
  }
  return { a, errors };
}

const seg = (name, options, value) => html`<div class="seg" role="radiogroup">${Object.entries(options).map(([k, n]) =>
  html`<label><input type="radio" name="${name}" value="${k}" ${String(value) === k && 'checked'}><span>${n}</span></label>`)}</div>`;

export function logView({ name, arg }) {
  const editing = name === 'activity' ? state.activities.find((a) => a.id === arg) : null;
  if (name === 'activity' && !editing) return { redirect: '#/sports' };
  let f;
  if (editing) f = toForm(editing);
  else {
    const draft = readDraft();
    f = draft && (!SPORTS[arg] || draft.sport === arg) ? draft : blank(SPORTS[arg] ? arg : lastActivity()?.sport ?? 'tennis');
  }
  if (!f.exercises?.length) f.exercises = [{ name: '', sets: [blankSet()] }];
  let errors = {};
  const err = (k) => errors[k] && html`<small class="error">${errors[k]}</small>`;
  const input = (k, label, attrs) => html`<label class="field">${label}<input name="${k}" value="${f[k] ?? ''}" autocomplete="off" ${attrs}>${err(k)}</label>`;
  const int = html`inputmode="numeric"`;

  const fields = () => html`
    ${!editing && html`<div class="sportpick">${seg('sport', Object.fromEntries(Object.entries(SPORTS).map(([k, s]) => [k, s.name])), f.sport)}</div>`}
    ${Object.keys(SPORTS[f.sport].kinds).length > 1 && seg('kind', SPORTS[f.sport].kinds, f.kind)}
    ${input('date', 'Date', html`type="date" max="${ymd()}"`)}
    ${f.kind === 'match' && html`
      ${input('opponent', f.sport === 'padel' ? 'Opponents (optional)' : 'Opponent', html`autocapitalize="words" list="opponents"`)}
      <datalist id="opponents">${[...new Set(of(f.sport).map((a) => a.opponent).filter(Boolean))].map((o) => html`<option value="${o}">`)}</datalist>
      ${input('score', f.sport === 'padel' ? 'Score (optional)' : 'Score', html`placeholder="6-4 3-6 7-5"`)}
      <div class="field">Result${f.sport === 'padel' && ' (optional)'}${seg('result', { W: 'Won', L: 'Lost' }, f.result)}${err('result')}</div>`}
    ${f.kind === 'round' && html`<div class="field">Holes${seg('holes', { 'h18': '18', 'h9': '9' }, `h${f.holes}`)}</div>${input('strokes', 'Strokes (optional)', int)}`}
    ${f.sport === 'run' && html`
      ${input('distance', 'Distance (km)', html`inputmode="decimal" placeholder="5.2"`)}
      <div class="field">Duration<div class="three">
        ${[['h', 'hours'], ['m', 'min'], ['s', 'sec']].map(([k, n]) => html`<label><input name="${k}" value="${f[k] ?? ''}" ${int} autocomplete="off"><span>${n}</span></label>`)}</div>${err('duration')}</div>
      <p class="pace" data-pace></p>`}
    ${f.sport === 'gym' && html`
      <datalist id="exercises">${[...new Set(of('gym').flatMap((a) => (a.exercises ?? []).map((e) => e.name)))].map((o) => html`<option value="${o}">`)}</datalist>
      ${f.exercises.map((e, i) => html`
        <fieldset class="exercise">
          <div class="exhead"><input name="ex.${i}" value="${e.name}" placeholder="Exercise" aria-label="Exercise ${i + 1}" list="exercises" autocapitalize="sentences" autocomplete="off">
            <button type="button" class="iconbtn" data-rmex="${i}" aria-label="Remove exercise ${i + 1}">${icon('close')}</button></div>
          ${e.sets.map((s, j) => html`<div class="set"><span>${j + 1}</span>
            <input name="set.${i}.${j}.reps" value="${s.reps ?? ''}" ${int} aria-label="Reps, set ${j + 1}" autocomplete="off"><span>reps</span>
            <input name="set.${i}.${j}.weight" value="${s.weight ?? ''}" inputmode="decimal" aria-label="Weight, set ${j + 1}" autocomplete="off"><span>kg</span>
            <button type="button" class="iconbtn" data-rmset="${i}.${j}" aria-label="Remove set ${j + 1}">${icon('close')}</button></div>`)}
          <button type="button" class="textbtn" data-addset="${i}">Add set</button>
        </fieldset>`)}
      ${err('exercises')}
      <button type="button" class="btn ghost wide" data-addex>Add exercise</button>`}
    ${f.sport !== 'run' && input('minutes', 'Duration in minutes (optional)', int)}
    <label class="field">Notes (optional)<textarea name="notes" rows="3">${f.notes ?? ''}</textarea></label>`;

  return {
    tab: 'sports',
    body: html`
      ${subHeader(editing ? describe(editing) : 'Log activity', editing ? `#/sports/${editing.sport}` : '#/sports')}
      ${editing?.source && html`<p class="quiet">Imported from a ${editing.source}.</p>`}
      <form novalidate><div data-fields></div>
        <button class="btn wide" type="submit">${editing ? 'Save changes' : 'Save activity'}</button>
        ${editing && html`<button class="btn danger wide" type="button" data-delete>Delete activity</button>`}
      </form>`,
    mount(root) {
      const form = root.querySelector('form'), box = form.querySelector('[data-fields]');
      const showPace = () => {
        const el = box.querySelector('[data-pace]');
        if (!el) return;
        const { a } = fromForm(f);
        el.textContent = a.distance && a.duration ? `Pace ${paceText(pace(a))}` : '';
      };
      const draw = () => { box.innerHTML = fields(); showPace(); };
      const keep = () => { if (!editing) localStorage.setItem(DRAFT, JSON.stringify(f)); };
      draw();
      form.addEventListener('input', (e) => {
        const { name: n, value } = e.target;
        if (n.startsWith('ex.')) f.exercises[n.slice(3)].name = value;
        else if (n.startsWith('set.')) { const [, i, j, k] = n.split('.'); f.exercises[i].sets[j][k] = value; }
        else if (n === 'holes') f.holes = Number(value.slice(1));
        else f[n] = value;
        if (n === 'sport') f.kind = Object.keys(SPORTS[value].kinds)[0];
        if (n === 'sport' || n === 'kind') { errors = {}; draw(); box.querySelector(`[name="${n}"][value="${value}"]`).focus(); }
        else showPace();
        keep();
      });
      form.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if ('addex' in d) { f.exercises.push({ name: '', sets: [blankSet()] }); draw(); box.querySelector(`[name="ex.${f.exercises.length - 1}"]`).focus(); }
        else if (d.addset) { const s = f.exercises[d.addset].sets; s.push({ ...(s.at(-1) ?? blankSet()) }); draw(); }
        else if (d.rmset) { const [i, j] = d.rmset.split('.'); f.exercises[i].sets.splice(j, 1); draw(); }
        else if (d.rmex) { f.exercises.splice(d.rmex, 1); draw(); }
        else if ('delete' in d) {
          if (!confirm('Delete this activity? This cannot be undone.')) return;
          state.activities = state.activities.filter((a) => a.id !== editing.id);
          await save();
          toast('Activity deleted');
          go(`#/sports/${editing.sport}`, true);
          return;
        } else return;
        keep();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const r = fromForm(f);
        errors = r.errors;
        if (Object.keys(errors).length) { draw(); box.querySelector('.error').scrollIntoView({ block: 'center' }); return; }
        if (editing) state.activities[state.activities.findIndex((a) => a.id === editing.id)] = r.a;
        else state.activities.push(r.a);
        await save();
        if (!editing) localStorage.removeItem(DRAFT);
        toast(editing ? 'Changes saved' : 'Activity saved');
        go(`#/sports/${r.a.sport}`, true);
      });
    },
  };
}

// --- Connections and import ------------------------------------------------
const status = (works) => html`<span class="status ${works ? 'works' : ''}">${works ? 'Working' : 'Not working'}</span>`;
export function connectView() {
  return {
    tab: 'sports',
    body: html`
      ${subHeader('Import activities', '#/sports')}
      <p>Importing is optional. Files are read on your phone and never uploaded.</p>
      <label class="btn wide file">Choose a file<input type="file" data-file multiple></label>
      <div data-preview></div>
      <h2>By file</h2>
      <p class="quiet">Tested with sample files, not yet with a file from your own account. Your Venu 4 records exercises, reps and weight in its Strength activity.</p>
      <section class="conn"><h3>Garmin strength workout ${status(true)}</h3>
        <p>Brings in exercises, reps and weight if your watch recorded them. On connect.garmin.com, open the activity, use the gear menu to export the original file, then choose that .zip here.</p></section>
      <section class="conn"><h3>Garmin activity list ${status(true)}</h3>
        <p>Brings in date, duration and distance for many activities at once. On connect.garmin.com, open your activity list and export it as CSV. It does not contain strength sets.</p></section>
      <section class="conn"><h3>Strava export ${status(true)}</h3>
        <p>Request your data download in Strava's account settings, then choose <b>activities.csv</b> from it.</p></section>
      <h2>Automatic</h2>
      <section class="conn"><h3>Garmin sync ${status(false)}</h3>
        <p>Garmin has a personal API, but it refuses requests from web apps. It would need a small helper program.</p></section>
      <section class="conn"><h3>Strava sync ${status(false)}</h3>
        <p>Strava now requires a paid subscription to use its API.</p></section>`,
    mount(root) {
      const box = root.querySelector('[data-preview]');
      root.querySelector('[data-file]').addEventListener('change', async (e) => {
        const found = [], problems = [];
        for (const file of e.target.files) {
          try { found.push(...await readActivityFile(file)); }
          catch (x) { problems.push(`${file.name}: ${x instanceof RangeError ? 'This file is damaged.' : x.message}`); }
        }
        e.target.value = '';
        const fresh = [], updates = [];
        let skipped = 0;
        for (const a of found) {
          const same = findSame(a, [...state.activities, ...fresh]);
          if (!same) fresh.push(a);
          else if (a.exercises?.length && !same.exercises?.length) updates.push([same, a.exercises]);
          else skipped++;
        }
        box.innerHTML = html`
          ${problems.map((p) => html`<p class="error">${p}</p>`)}
          ${fresh.length > 0 && html`<h2>${plural(fresh.length, 'new activity', 'new activities')}</h2>
            <ul class="list">${fresh.slice(0, 8).map((a) => html`<li class="row"><div><b>${describe(a)}</b><span>${detail(a)}</span></div><time>${fullDate(a.date)}</time></li>`)}</ul>
            ${fresh.length > 8 && html`<p class="quiet">and ${fresh.length - 8} more</p>`}
            ${fresh.some((a) => a.kind === 'practice') && html`<p class="quiet">Tennis, padel and golf come in as practice. To record a match or round, open it afterwards and change the type.</p>`}`}
          ${updates.length > 0 && html`<p>Strength sets will be added to ${plural(updates.length, 'workout')} already in your log.</p>`}
          ${skipped > 0 && html`<p class="quiet">${plural(skipped, 'activity', 'activities')} already in your log, skipped.</p>`}
          ${fresh.length + updates.length > 0 && html`<button class="btn wide" data-add>Add to my log</button>`}`;
        box.querySelector('[data-add]')?.addEventListener('click', async () => {
          for (const [a, exercises] of updates) a.exercises = exercises;
          state.activities.push(...fresh.map((a) => ({ ...a, id: uid(), created: Date.now(), notes: '' })));
          await save();
          toast('Added to your log');
          go('#/sports', true);
        });
      });
    },
  };
}

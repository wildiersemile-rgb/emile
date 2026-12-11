// The exam planning: one calendar with study days, exams and deadlines.
import { html, uid, ymd, addDays, weekStart, longDate, shortDate, icon, subHeader, toast } from './lib.js';
import { state, save } from './store.js';

const TYPES = { study: 'Study day', exam: 'Exam', deadline: 'Deadline', other: 'Other' };
const RANK = { exam: 0, deadline: 1, study: 2, other: 3 };
export const onDay = (date) => state.plan.filter((p) => p.date === date).sort((a, b) => RANK[a.type] - RANK[b.type]);
const course = (id) => state.courses.find((c) => c.id === id);
const short = (p) => (p.courseId && course(p.courseId)?.code) || p.text.split(',')[0].replace(/ exam$/i, '');
/** Study days show the course, exams the course and the kind of exam, everything else its own description. */
export const label = (p) => {
  const name = p.courseId && course(p.courseId)?.name;
  const text = p.type === 'study' ? name || p.text
    : p.type !== 'exam' ? p.text
    : name ? `${name} ${/exam/i.test(p.text) ? p.text.toLowerCase() : 'exam'}`
    : /exam/i.test(p.text) ? p.text : `${p.text} exam`;
  return p.time ? `${text}, ${p.time}` : text;
};
/** Planned study days for a course from today on. */
export const studyDaysLeft = (id) => state.plan.filter((p) => p.courseId === id && p.type === 'study' && p.date >= ymd()).length;
export const plannedCourse = () => onDay(ymd()).find((p) => p.type === 'study' && p.courseId)?.courseId;

let picked = null;
export function planView() {
  const dates = state.plan.map((p) => p.date).sort();
  const first = weekStart(dates[0] ?? ymd()), last = dates.at(-1) ?? addDays(ymd(), 27);
  const from = first < weekStart(ymd()) && last >= ymd() ? weekStart(ymd()) : first;
  const weeks = [];
  for (let w = from; w <= last || weeks.length < 4; w = addDays(w, 7)) weeks.push(w);
  picked ??= ymd();
  const day = onDay(picked);
  return {
    tab: 'study',
    body: html`
      ${subHeader('Exam planning', '#/study')}
      <div class="cal" role="grid" aria-label="Planning">
        <div class="calhead" aria-hidden="true">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => html`<span>${d}</span>`)}</div>
        ${weeks.map((w) => html`<div class="calweek" role="row">${Array.from({ length: 7 }, (_, i) => addDays(w, i)).map((d, i) => {
          const list = onDay(d), top = list[0];
          const n = Number(d.slice(8));
          return html`<button role="gridcell" data-day="${d}" class="${top?.type ?? ''} ${d < ymd() ? 'gone' : ''} ${d === ymd() ? 'today' : ''}" ${d === picked && html`aria-selected="true"`}
            aria-label="${longDate(d)}${list.length ? `: ${list.map(label).join(', ')}` : ''}"><b>${n === 1 || (d === from && i === 0) ? shortDate(d) : n}</b><span>${top ? short(top) : ''}</span>${list.length > 1 && html`<i>+${list.length - 1}</i>`}</button>`;
        })}</div>`)}
      </div>
      <section class="dayview"><h2>${picked === ymd() ? `Today, ${longDate(picked)}` : longDate(picked)}</h2>
        ${day.length ? html`<ul class="list">${day.map((p) => html`<li class="row"><div><b>${label(p)}</b><span>${TYPES[p.type]}</span></div>
          <button class="iconbtn" data-rm="${p.id}" aria-label="Remove ${label(p)}">${icon('close')}</button></li>`)}</ul>` : html`<p class="quiet">Nothing planned.</p>`}
        <details><summary>Add to this day</summary><form>
          <label class="field">What<select name="what">${state.courses.map((c) => html`<option value="${c.id}">${c.name}</option>`)}<option value="">Something else</option></select></label>
          <label class="field" data-text ${state.courses.length > 0 && 'hidden'}>Description<input name="text" autocomplete="off"></label>
          <label class="field">Type<select name="type">${Object.entries(TYPES).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select></label>
          <button class="btn wide">Add</button></form></details>
      </section>`,
    mount(root, rerender) {
      const form = root.querySelector('form');
      form.elements.what.addEventListener('change', (e) => { form.querySelector('[data-text]').hidden = !!e.target.value; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const courseId = form.elements.what.value || null, text = form.elements.text.value.trim();
        if (!courseId && !text) { toast('Describe what you are planning'); return; }
        const type = form.elements.type.value;
        state.plan.push({ id: uid(), date: picked, type, courseId, text: courseId ? course(courseId).name : text });
        if (type === 'exam' && courseId) course(courseId).examDate = picked;
        await save();
        rerender();
      });
      root.addEventListener('click', async (e) => {
        const d = e.target.closest('[data-day]'), rm = e.target.closest('[data-rm]');
        if (d) { picked = d.dataset.day; rerender(); }
        else if (rm) { state.plan = state.plan.filter((p) => p.id !== rm.dataset.rm); await save(); rerender(); }
      });
    },
  };
}

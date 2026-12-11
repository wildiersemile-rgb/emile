import { html, uid, ymd, daysBetween, longDate, shortDate, plural, icon, subHeader, shuffle, toast, go } from './lib.js';
import { state, save } from './store.js';
import { quizPrompt, parseQuiz } from './quizformat.js';
import { onDay, label, studyDaysLeft, plannedCourse } from './plan.js';
import { addQuestions, readPack, importPack } from './pack.js';

const course = (id) => state.courses.find((c) => c.id === id);
const inChapter = (id) => state.questions.filter((q) => q.chapterId === id);
const inCourse = (id) => state.questions.filter((q) => q.courseId === id);
const isWrong = (q) => q.last && !q.last.ok;
const known = (qs) => qs.filter((q) => q.last?.ok).length;
const openSession = (chapterId) => state.sessions.find((s) => s.chapterId === chapterId && !s.finishedAt);
const countdown = (date) => {
  if (!date) return 'No exam date';
  const n = daysBetween(ymd(), date);
  return n < 0 ? 'Exam done' : n === 0 ? 'Exam today' : n === 1 ? 'Exam tomorrow' : `${n} days`;
};
const byExam = (a, b) => (a.examDate || '9999').localeCompare(b.examDate || '9999');
const upcoming = () => state.courses.filter((c) => c.examDate && c.examDate >= ymd()).sort(byExam);
export const nextExam = () => upcoming()[0];
const meter = (qs) => html`<div class="meter" role="img" aria-label="${known(qs)} of ${qs.length} known"><i style="width:${qs.length ? (known(qs) / qs.length) * 100 : 0}%"></i></div>`;

/** Where "Continue studying" goes: an unfinished quiz first, then the nearest exam. */
export function continueStudy() {
  const s = state.sessions.filter((x) => !x.finishedAt).sort((a, b) => (b.touched ?? b.startedAt) - (a.touched ?? a.startedAt))[0];
  if (s) {
    const c = course(s.courseId), ch = c?.chapters.find((x) => x.id === s.chapterId);
    if (ch) return { href: `#/quiz/${s.id}`, title: ch.name, note: `${c.name}, question ${s.answers.length + 1} of ${s.items.length}` };
  }
  const today = course(plannedCourse());
  const c = (today && inCourse(today.id).length ? today : null) ?? upcoming().find((x) => inCourse(x.id).length) ?? nextExam();
  if (c) return { href: `#/course/${c.id}`, title: c.name, note: inCourse(c.id).length ? `${known(inCourse(c.id))} of ${inCourse(c.id).length} questions known` : 'Add a quiz to start' };
  return { href: '#/study', title: state.courses.length ? 'Your courses' : 'Set up your exams', note: state.courses.length ? 'Pick a chapter' : 'Add your courses and dates' };
}

// --- Courses ---------------------------------------------------------------
export function studyView() {
  if (!state.courses.length) return setupView();
  const done = (c) => (c.examDate && c.examDate < ymd() ? 1 : 0);
  const today = onDay(ymd());
  return {
    tab: 'study',
    body: html`
      <header class="top"><h1>Study</h1><a class="btn small" href="#/import">${icon('plus')}Add quiz</a></header>
      <a class="row today" href="#/plan"><div><span>Today</span><b>${today.length ? today.map(label).join(', ') : 'Nothing planned'}</b></div><em>Planning${icon('next')}</em></a>
      <ul class="courses">${[...state.courses].sort((a, b) => done(a) - done(b) || byExam(a, b)).map((c) => {
        const qs = inCourse(c.id), left = studyDaysLeft(c.id);
        return html`<li><a href="#/course/${c.id}">
          <div class="when"><b>${countdown(c.examDate)}</b>${c.examDate && html`<span>${longDate(c.examDate)}</span>`}</div>
          <h2>${c.name}</h2>
          ${qs.length > 0 && meter(qs)}
          <p>${[qs.length ? `${known(qs)} of ${plural(qs.length, 'question')} known` : c.external ? 'Studied outside the app' : 'No questions yet', left && `${plural(left, 'study day')} left`].filter(Boolean).join(', ')}</p>
        </a></li>`;
      })}</ul>
      <a class="btn ghost wide" href="#/editcourse">Add a course</a>`,
  };
}

function setupView() {
  return {
    tab: 'study',
    body: html`
      <header class="top"><h1>Study</h1></header>
      <p>Do you have a study pack? It fills in your courses, planning and quizzes in one go.</p>
      <label class="btn wide file">Load a study pack<input type="file" data-pack></label>
      <h2>Or enter your exams</h2>
      <form class="setup">
        ${[1, 2, 3, 4].map((i) => html`<fieldset><legend>Exam ${i}</legend>
          <label class="field">Course<input name="n${i}" autocomplete="off" autocapitalize="sentences"></label>
          <label class="field">Exam date<input name="d${i}" type="date"></label></fieldset>`)}
        <small class="error" data-error></small>
        <button class="btn wide">Save courses</button>
      </form>
      <p class="quiet center">Restoring a backup? Open <a href="#/settings">Settings</a>.</p>`,
    mount(root, rerender) {
      wirePack(root, rerender);
      root.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const d = new FormData(e.target);
        const list = [1, 2, 3, 4].map((i) => ({ id: uid(), name: d.get(`n${i}`).trim(), examDate: d.get(`d${i}`) || null, chapters: [] }));
        const error = root.querySelector('[data-error]');
        if (list.some((c) => !c.name && c.examDate)) { error.textContent = 'Every exam date needs a course name.'; return; }
        const named = list.filter((c) => c.name);
        if (!named.length) { error.textContent = 'Enter at least one course name.'; return; }
        state.courses.push(...named);
        await save();
        rerender();
      });
    },
  };
}

/** Connects a file button to the study pack import. */
export function wirePack(root, done) {
  root.querySelector('[data-pack]').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let pack;
    try { pack = readPack(await f.text()); } catch (x) { toast(x.message); return; }
    const n = await importPack(pack);
    toast(n ? `${plural(n, 'question')} added` : 'Everything was already in the app');
    done();
  });
}

export function courseView({ arg }) {
  const c = course(arg);
  if (!c) return { redirect: '#/study' };
  const len = state.settings.quizLength;
  return {
    tab: 'study',
    body: html`
      ${subHeader(c.name, '#/study')}
      <p class="examline"><b>${countdown(c.examDate)}</b>${c.examDate && html` <span>${longDate(c.examDate)}${c.examTime && html`<br>${c.examTime}`}</span>`}<a href="#/editcourse/${c.id}">Edit</a></p>
      ${inCourse(c.id).length > 0 && html`<div class="field">Questions per quiz
        <div class="seg" role="radiogroup" data-length>${[5, 10, 20].map((n) => html`<label><input type="radio" name="len" value="${n}" ${n === len && 'checked'}><span>${n}</span></label>`)}</div></div>`}
      ${c.chapters.length === 0 && c.external && html`<p>You study this course outside the app. Its study days are in your <a href="#/plan">planning</a>.</p>`}
      ${c.chapters.length === 0 && !c.external && html`<div class="empty"><h2>No chapters yet</h2><p>Add one below, or import a quiz and its chapters are created for you.</p></div>`}
      <ul class="chapters">${c.chapters.map((ch) => {
        const qs = inChapter(ch.id), open = openSession(ch.id), wrong = qs.filter(isWrong).length;
        const last = state.sessions.filter((s) => s.chapterId === ch.id && s.finishedAt && s.kind === 'quiz').sort((a, b) => b.finishedAt - a.finishedAt)[0];
        return html`<li>
          <h2>${ch.name}</h2>
          ${qs.length ? html`${meter(qs)}
            <p>${known(qs)} of ${qs.length} known${last && `. Last quiz ${score(last)}/${last.items.length}, ${shortDate(ymd(new Date(last.finishedAt)))}`}</p>
            <div class="actions">
              ${open ? html`<a class="btn small" href="#/quiz/${open.id}">Resume, ${open.answers.length} of ${open.items.length}</a><button class="btn ghost small" data-start="${ch.id}">Start over</button>`
                : html`<button class="btn small" data-start="${ch.id}">Start quiz</button>${wrong > 0 && html`<button class="btn ghost small" data-retry="${ch.id}">Retry ${wrong} wrong</button>`}`}
            </div>` : html`<p>No questions yet. <a href="#/import/${c.id}">Add a quiz</a></p>`}
        </li>`;
      })}</ul>
      ${!c.external && html`<form class="inline" data-addchapter><input name="name" placeholder="New chapter" aria-label="New chapter name" autocomplete="off" autocapitalize="sentences"><button class="btn ghost">Add</button></form>
      <a class="btn wide" href="#/import/${c.id}">Add a quiz to this course</a>`}`,
    mount(root, rerender) {
      root.querySelector('[data-length]')?.addEventListener('change', async (e) => { state.settings.quizLength = Number(e.target.value); await save(); });
      root.querySelector('[data-addchapter]')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = e.target.elements.name.value.trim();
        if (!name) return;
        c.chapters.push({ id: uid(), name });
        await save();
        rerender();
      });
      root.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-start],[data-retry]');
        if (b) await startQuiz(c.id, b.dataset.start ?? b.dataset.retry, 'retry' in b.dataset);
      });
    },
  };
}

const score = (s) => s.answers.filter((a) => a.ok).length;

async function startQuiz(courseId, chapterId, retry) {
  const qs = inChapter(chapterId);
  const pool = retry ? qs.filter(isWrong)
    // New questions first, then wrong ones, then those answered longest ago.
    : shuffle(qs).sort((a, b) => rank(a) - rank(b) || (a.last?.at ?? 0) - (b.last?.at ?? 0));
  const items = shuffle(pool.slice(0, state.settings.quizLength)).map((q) => ({ q: q.id, order: shuffle(q.options.map((_, i) => i)) }));
  if (!items.length) return;
  const s = { id: uid(), courseId, chapterId, kind: retry ? 'retry' : 'quiz', items, answers: [], startedAt: Date.now(), finishedAt: null };
  state.sessions = state.sessions.filter((x) => x.chapterId !== chapterId || x.finishedAt);
  state.sessions.push(s);
  await save();
  go(`#/quiz/${s.id}`);
}
const rank = (q) => (!q.last ? 0 : q.last.ok ? 2 : 1);

export function editCourseView({ arg }) {
  const c = arg ? course(arg) : { name: '', examDate: '', chapters: [] };
  if (!c) return { redirect: '#/study' };
  const back = arg ? `#/course/${arg}` : '#/study';
  return {
    tab: 'study',
    body: html`
      ${subHeader(arg ? 'Edit course' : 'Add a course', back)}
      <form>
        <label class="field">Course<input name="name" value="${c.name}" required autocomplete="off"></label>
        <label class="field">Short name for the planning (optional)<input name="code" value="${c.code ?? ''}" maxlength="5" autocomplete="off" autocapitalize="characters"></label>
        <label class="field">Exam date<input name="examDate" type="date" value="${c.examDate ?? ''}"></label>
        <label class="field">Exam time (optional)<input name="examTime" value="${c.examTime ?? ''}" placeholder="09:00 to 12:00" autocomplete="off"></label>
        ${c.chapters.length > 0 && html`<h2>Chapters</h2>${c.chapters.map((ch, i) => html`<div class="inline">
          <input name="ch.${ch.id}" value="${ch.name}" aria-label="Chapter ${i + 1}" autocomplete="off">
          <button type="button" class="iconbtn" data-rm="${ch.id}" aria-label="Delete ${ch.name}">${icon('close')}</button></div>`)}`}
        <button class="btn wide">Save course</button>
        ${arg && html`<button type="button" class="btn danger wide" data-delete>Delete course</button>`}
      </form>`,
    mount(root) {
      const form = root.querySelector('form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const d = new FormData(form), name = d.get('name').trim();
        if (!name) return;
        const target = arg ? c : { id: uid(), chapters: [] };
        const before = target.examDate;
        Object.assign(target, { name, code: d.get('code').trim(), examDate: d.get('examDate') || null, examTime: d.get('examTime').trim() });
        // Keep the exam in the planning on the same day.
        if (before !== target.examDate || !state.plan.some((p) => p.courseId === target.id && p.type === 'exam')) {
          state.plan = state.plan.filter((p) => !(p.courseId === target.id && p.type === 'exam'));
          if (target.examDate) state.plan.push({ id: uid(), date: target.examDate, type: 'exam', courseId: target.id, text: name });
        }
        for (const p of state.plan) if (p.courseId === target.id && p.type === 'exam') p.time = target.examTime;
        for (const ch of target.chapters) ch.name = d.get(`ch.${ch.id}`)?.trim() || ch.name;
        if (!arg) state.courses.push(target);
        await save();
        go(`#/course/${target.id}`, true);
      });
      form.addEventListener('click', async (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) {
          const id = rm.dataset.rm, n = inChapter(id).length;
          if (!confirm(`Delete this chapter${n ? ` and its ${plural(n, 'question')}` : ''}? This cannot be undone.`)) return;
          c.chapters = c.chapters.filter((x) => x.id !== id);
          state.questions = state.questions.filter((q) => q.chapterId !== id);
          state.sessions = state.sessions.filter((s) => s.chapterId !== id);
          await save();
          rm.closest('.inline').remove();
        } else if (e.target.closest('[data-delete]')) {
          if (!confirm(`Delete ${c.name} with all its chapters, questions and results? This cannot be undone.`)) return;
          state.courses = state.courses.filter((x) => x.id !== c.id);
          state.questions = state.questions.filter((q) => q.courseId !== c.id);
          state.sessions = state.sessions.filter((s) => s.courseId !== c.id);
          state.plan = state.plan.filter((p) => p.courseId !== c.id);
          await save();
          toast('Course deleted');
          go('#/study', true);
        }
      });
    },
  };
}

// --- Quiz ------------------------------------------------------------------
export function quizView({ arg }) {
  const s = state.sessions.find((x) => x.id === arg);
  if (!s) return { redirect: '#/study' };
  const c = course(s.courseId), ch = c.chapters.find((x) => x.id === s.chapterId);
  const q = (i) => state.questions.find((x) => x.id === s.items[i].q);
  return {
    immersive: true,
    body: html`<div class="quiz" data-quiz></div>`,
    mount(root) {
      const box = root.querySelector('[data-quiz]');
      let i = s.answers.length, picked = null;

      const ask = () => {
        const item = s.items[i], cur = q(i);
        const ok = picked !== null && picked === cur.answer;
        const last = i === s.items.length - 1;
        box.innerHTML = html`
          <header><a class="iconbtn" href="#/course/${c.id}" aria-label="Close quiz, progress is saved">${icon('close')}</a>
            <div class="progress" role="img" aria-label="Question ${i + 1} of ${s.items.length}"><i style="width:${((i + (picked !== null ? 1 : 0)) / s.items.length) * 100}%"></i></div>
            <span>${i + 1}/${s.items.length}</span></header>
          <div class="ask"><small>${ch.name}</small><h1 tabindex="-1">${cur.q}</h1></div>
          <div class="options">${item.order.map((o) => {
            const cls = picked === null ? '' : o === cur.answer ? 'right' : o === picked ? 'wrong' : 'dim';
            return html`<button data-o="${o}" class="${cls}" ${picked !== null && 'disabled'}>
              <span>${cur.options[o]}</span>${cls === 'right' && html`<em>${icon('check')}${ok ? 'Correct' : 'Answer'}</em>`}${cls === 'wrong' && html`<em>${icon('close')}Yours</em>`}</button>`;
          })}</div>
          ${picked !== null && html`<div class="feedback" role="status"><b>${ok ? 'Correct' : 'Not quite'}</b><p>${cur.explanation}</p>${cur.source && html`<small>${cur.source}</small>`}</div>
            <div class="nextbar"><button class="btn wide" data-next>${last ? 'See result' : 'Next question'}</button></div>`}`;
        if (picked !== null) box.querySelector('.feedback').scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        else { scrollTo(0, 0); box.querySelector('h1').focus({ preventScroll: true }); }
      };

      const result = () => {
        const n = score(s), wrong = s.answers.map((a, k) => ({ ...a, item: q(k) })).filter((a) => !a.ok && a.item);
        box.innerHTML = html`
          <header><a class="iconbtn" href="#/course/${c.id}" aria-label="Back to course">${icon('close')}</a><span></span></header>
          <div class="result"><small>${ch.name}</small><h1>${n} of ${s.items.length} correct</h1>
            <p>${wrong.length ? `Go over ${wrong.length === 1 ? 'the one' : `the ${wrong.length}`} you missed, then try again.` : 'Nothing to retry here.'}</p></div>
          ${wrong.length > 0 && html`<ul class="review">${wrong.map((a) => html`<li><h2>${a.item.q}</h2>
            <p class="no">${icon('close')}<span>${a.item.options[a.pick]}</span></p><p class="yes">${icon('check')}<span>${a.item.options[a.item.answer]}</span></p>
            <p>${a.item.explanation}</p></li>`)}</ul>`}
          <div class="nextbar">
            ${inChapter(ch.id).some(isWrong) && html`<button class="btn wide" data-again="retry">Retry wrong questions</button>`}
            <button class="btn ghost wide" data-again="quiz">New quiz</button></div>`;
        scrollTo(0, 0);
      };

      box.addEventListener('click', async (e) => {
        const o = e.target.closest('[data-o]'), again = e.target.closest('[data-again]');
        if (o && picked === null) {
          picked = Number(o.dataset.o);
          const cur = q(i), ok = picked === cur.answer;
          cur.last = { ok, at: Date.now() };
          s.answers.push({ pick: picked, ok });
          s.touched = Date.now();
          if (s.answers.length === s.items.length) s.finishedAt = Date.now();
          ask();
          await save();
        } else if (e.target.closest('[data-next]')) {
          i++;
          picked = null;
          if (i < s.items.length) ask(); else result();
        } else if (again) await startQuiz(c.id, ch.id, again.dataset.again === 'retry');
      });
      if (s.finishedAt) result(); else ask();
    },
  };
}

// --- Import ----------------------------------------------------------------
export function importView({ arg }) {
  if (!state.courses.length) return { redirect: '#/study' };
  let courseId = course(arg)?.id ?? (state.courses.length === 1 ? state.courses[0].id : null);
  return {
    tab: 'study',
    body: html`
      ${subHeader('Add a quiz', arg ? `#/course/${arg}` : '#/study')}
      <ol class="steps">
        <li><h2>Choose the course</h2>
          <select data-course aria-label="Course"><option value="">Choose a course</option>${state.courses.map((c) => html`<option value="${c.id}" ${c.id === courseId && 'selected'}>${c.name}</option>`)}</select></li>
        <li><h2>Ask Claude for the quiz</h2>
          <p>Copy the instructions. In the Claude app, attach the PowerPoints for this course, paste the instructions and send.</p>
          <label class="field">Questions per chapter<select data-count>${[5, 10, 15, 20].map((n) => html`<option ${n === 10 && 'selected'}>${n}</option>`)}</select></label>
          <button class="btn ghost wide" data-copy>Copy instructions</button></li>
        <li><h2>Bring the answer back</h2>
          <p>Copy Claude's whole reply and paste it here, or choose the file it made.</p>
          <button class="btn wide" data-paste>Paste quiz</button>
          <label class="btn ghost wide file">Choose a file<input type="file" data-file></label>
          <details><summary>Paste by hand</summary><textarea rows="5" data-text aria-label="Quiz text" spellcheck="false" autocapitalize="off"></textarea><button class="btn ghost wide" data-check>Check this text</button></details></li>
      </ol>
      <div data-preview></div>
      <details class="note"><summary>Why can't the app read my slides itself?</summary>
        <p>That needs a paid Claude API key. Going through the Claude app uses the account you already have, so this stays free.</p></details>`,
    mount(root) {
      const $ = (s) => root.querySelector(s), box = $('[data-preview]');
      let parsed = null;
      const fail = (msg) => { parsed = null; box.innerHTML = html`<p class="error">${msg}</p>`; box.scrollIntoView({ block: 'center' }); };

      const show = () => {
        const c = course(courseId), same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
        box.innerHTML = html`<section class="found"><h2>${plural(parsed.total, 'question')} found</h2>
          ${parsed.skipped > 0 && html`<p class="error">${plural(parsed.skipped, 'question')} left out because ${parsed.skipped === 1 ? 'it was' : 'they were'} incomplete.</p>`}
          ${!c ? html`<p>Choose the course at the top to continue.</p>` : html`
            <p>These will be added to <b>${c.name}</b>. Check the chapters:</p>
            ${parsed.chapters.map((g, i) => html`<label class="field">${g.name} (${g.questions.length})
              <select data-chapter="${i}"><option value="">New chapter: ${g.name}</option>${c.chapters.map((ch) => html`<option value="${ch.id}" ${same(ch.name, g.name) && 'selected'}>${ch.name}</option>`)}</select></label>`)}
            <button class="btn wide" data-add>Add ${plural(parsed.total, 'question')}</button>`}</section>`;
        box.scrollIntoView({ block: 'start' });
      };
      const check = (text) => {
        try { parsed = parseQuiz(text); } catch (x) { fail(x.message); return; }
        courseId ??= state.courses.find((c) => c.name.toLowerCase() === parsed.course.toLowerCase())?.id ?? null;
        $('[data-course]').value = courseId ?? '';
        show();
      };

      $('[data-course]').addEventListener('change', (e) => { courseId = e.target.value || null; if (parsed) show(); });
      $('[data-copy]').addEventListener('click', async () => {
        const c = course(courseId);
        if (!c) { toast('Choose the course first'); return; }
        try { await navigator.clipboard.writeText(quizPrompt(c, Number($('[data-count]').value))); toast('Instructions copied'); }
        catch { toast('Copying was blocked by the browser'); }
      });
      $('[data-paste]').addEventListener('click', async () => {
        let text;
        try { text = await navigator.clipboard.readText(); }
        catch { $('details').open = true; $('[data-text]').focus(); toast('Paste the text in the box'); return; }
        check(text);
      });
      $('[data-check]').addEventListener('click', () => check($('[data-text]').value));
      $('[data-file]').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) check(await f.text()); });
      box.addEventListener('click', async (e) => {
        if (!e.target.closest('[data-add]')) return;
        const c = course(courseId);
        const { added, repeats } = addQuestions(c, parsed.chapters, (i) => box.querySelector(`[data-chapter="${i}"]`).value);
        await save();
        toast(`${plural(added, 'question')} added${repeats ? `, ${repeats} already there` : ''}`);
        go(`#/course/${c.id}`, true);
      });
    },
  };
}

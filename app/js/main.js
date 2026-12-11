import { html, ymd, longDate, relDate, daysBetween, plural, icon, subHeader, toast, go } from './lib.js';
import { state, load, save, exportBackup, readBackup, restore } from './store.js';
import { sportsView, logView, connectView, weekCount, lastActivity, describe } from './sports.js';
import { goalsView, ratingView, goalLine } from './goals.js';
import { planView, onDay, label } from './plan.js';
import { studyView, courseView, editCourseView, quizView, importView, wirePack, continueStudy, nextExam } from './study.js';
import { newsView, newsTile, loadNews } from './news.js';

/** Date for use inside a sentence: "yesterday", but "9 Dec". */
const midDate = (d) => relDate(d).replace(/^[TY](?=\w+day$)/, (c) => c.toLowerCase());
const hasData = () => state.activities.length + state.courses.length > 0;
const backupDue = () => hasData() && daysBetween(state.settings.lastBackup ?? state.settings.created, ymd()) >= 14;

function homeView() {
  const today = onDay(ymd()), exam = nextExam(), last = lastActivity(), study = continueStudy();
  const n = exam && daysBetween(ymd(), exam.examDate);
  return {
    tab: 'home',
    body: html`
      <header class="top home"><div><p class="brand">EMILE</p><h1>${longDate(ymd())}</h1>
        ${today.length > 0 && html`<p><a class="plain" href="#/plan">Today: ${today.map(label).join(', ')}</a></p>`}
        ${exam && html`<p>${exam.name} exam ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}</p>`}</div>
        <a class="iconbtn" href="#/settings" aria-label="Settings">${icon('gear')}</a></header>
      <div class="court">
        <a class="back" href="#/log"><span>Log an activity</span><b>${plural(weekCount(), 'session')} this week</b><small>${goalLine() || (last ? `Last: ${describe(last).toLowerCase()}, ${midDate(last.date)}` : 'Tennis, running, gym, padel or golf')}</small></a>
        <a href="${study.href}"><span>Continue studying</span><b>${study.title}</b><small>${study.note}</small></a>
        <a href="#/news"><span>Today's briefing</span><b data-nt></b><small data-nn></small></a>
      </div>
      ${backupDue() && html`<a class="row link" href="#/settings"><div><b>Back up your data</b><span>It is only stored on this phone</span></div>${icon('next')}</a>`}`,
    async mount(root) {
      const fill = () => { const t = newsTile(); root.querySelector('[data-nt]').textContent = t.title; root.querySelector('[data-nn]').textContent = t.note; };
      fill();
      await loadNews();
      if (root.querySelector('[data-nt]')) fill();
    },
  };
}

function settingsView() {
  const last = state.settings.lastBackup;
  return {
    tab: 'home',
    body: html`
      ${subHeader('Settings', '#/')}
      <h2>Backup</h2>
      <p>Your activities and quizzes are stored only on this device. Save a backup to Files or iCloud Drive now and then.</p>
      <p class="quiet">${last ? `Last backup: ${midDate(last)}` : 'No backup yet'}. ${plural(state.activities.length, 'activity', 'activities')}, ${plural(state.questions.length, 'question')}.</p>
      <button class="btn wide" data-backup>Save a backup</button>
      <label class="btn ghost wide file">Restore a backup<input type="file" data-restore></label>
      <h2>Study pack</h2>
      <p>Add courses, planning and quizzes from a file. Your results are kept.</p>
      <label class="btn ghost wide file">Load a study pack<input type="file" data-pack></label>
      <h2>Put EMILE on your iPhone</h2>
      <p>Open this page in Safari, tap Share, then <b>Add to Home Screen</b>. Do this before you enter data: the installed app keeps its own copy, separate from Safari.</p>`,
    mount(root, rerender) {
      wirePack(root, rerender);
      root.querySelector('[data-backup]').addEventListener('click', async () => {
        const file = new File([exportBackup()], `emile-backup-${ymd()}.json`, { type: 'application/json' });
        try {
          if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
          else {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(file);
            a.download = file.name;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
          }
        } catch (e) { if (e.name !== 'AbortError') toast('The backup could not be saved'); return; }
        state.settings.lastBackup = ymd();
        await save();
        rerender();
      });
      root.querySelector('[data-restore]').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        let s;
        try { s = readBackup(await f.text()); } catch { toast('That file is not an EMILE backup'); return; }
        if (hasData() && !confirm(`Replace everything in the app with this backup (${plural(s.activities.length, 'activity', 'activities')}, ${plural(s.questions.length, 'question')})?`)) return;
        await restore(s);
        toast('Backup restored');
        rerender();
      });
    },
  };
}

const ROUTES = {
  '': homeView, settings: settingsView,
  sports: sportsView, goals: goalsView, rating: ratingView, plan: planView, log: logView, activity: logView, connect: connectView,
  study: studyView, course: courseView, editcourse: editCourseView, quiz: quizView, import: importView,
  news: newsView,
};
const TABS = [['home', '#/', 'Home'], ['sports', '#/sports', 'Sports'], ['study', '#/study', 'Study'], ['news', '#/news', 'News']];

function render() {
  const [, name = '', arg] = location.hash.split('/');
  const v = (ROUTES[name] ?? homeView)({ name, arg });
  if (v.redirect) { go(v.redirect, true); return; }
  // A fresh element per screen, so listeners from the previous screen disappear with it.
  const root = document.createElement('div');
  root.className = 'screen';
  root.innerHTML = v.body;
  document.getElementById('view').replaceChildren(root);
  document.body.classList.toggle('immersive', !!v.immersive);
  document.getElementById('tabs').innerHTML = html`${TABS.map(([id, href, label]) => html`<a href="${href}" ${id === v.tab && html`aria-current="page"`}>${icon(id)}<span>${label}</span></a>`)}`;
  v.mount?.(root, () => { const y = scrollY; render(); scrollTo(0, y); });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-replace]');
  if (a) { e.preventDefault(); go(a.getAttribute('href'), true); }
});
window.addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
window.addEventListener('unhandledrejection', () => toast('Something went wrong. Your last change may not be saved.'));

// Opening the app again the next morning should show the new day, without disturbing a form or quiz.
let shownDay = ymd();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || ymd() === shownDay) return;
  shownDay = ymd();
  if (['', 'sports', 'study', 'news'].includes(location.hash.split('/')[1] ?? '')) render();
});

try {
  await load();
  render();
} catch {
  document.getElementById('view').innerHTML = '<div class="empty"><h2>Your data could not be opened</h2><p>Close the app and open it again. If you are in private browsing, switch that off.</p></div>';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

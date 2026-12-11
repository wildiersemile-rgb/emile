// A study pack is one file with courses, planning, ratings and quizzes. Importing it again adds only what is new.
import { uid } from './lib.js';
import { state, save } from './store.js';
import { parseChapters } from './quizformat.js';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Adds questions to a course, creating chapters where needed. pick(i) may choose an existing chapter id. */
export function addQuestions(course, chapters, pick = () => null) {
  let added = 0, repeats = 0;
  chapters.forEach((g, i) => {
    let id = pick(i);
    id ||= id === null ? course.chapters.find((ch) => same(ch.name, g.name))?.id : null;
    if (!id) { id = uid(); course.chapters.push({ id, name: g.name }); }
    const have = new Set(state.questions.filter((q) => q.chapterId === id).map((q) => q.q.toLowerCase()));
    for (const q of g.questions) {
      const key = q.q.toLowerCase();
      if (have.has(key)) { repeats++; continue; }
      have.add(key);
      state.questions.push({ ...q, id: uid(), courseId: course.id, chapterId: id, last: null });
      added++;
    }
  });
  return { added, repeats };
}

export function readPack(text) {
  let p;
  try { p = JSON.parse(text); } catch { throw new Error('This file is not a study pack.'); }
  if (p?.format !== 'emile-pack' || !Array.isArray(p.courses)) throw new Error('This file is not a study pack.');
  return p;
}

export async function importPack(p) {
  let added = 0;
  for (const c of p.courses) {
    let course = state.courses.find((x) => same(x.name, c.name));
    if (!course) { course = { id: uid(), name: c.name, chapters: [] }; state.courses.push(course); }
    for (const k of ['code', 'examDate', 'examTime', 'external']) if (c[k] !== undefined) course[k] = c[k];
    added += addQuestions(course, parseChapters(c.chapters ?? []).chapters).added;
  }
  for (const e of p.plan ?? []) {
    const courseId = e.course ? state.courses.find((c) => same(c.name, e.course))?.id ?? null : null;
    const text = e.text ?? e.course;
    if (!state.plan.some((x) => x.date === e.date && x.type === e.type && (courseId ? x.courseId === courseId : x.text === text)))
      state.plan.push({ id: uid(), date: e.date, type: e.type, courseId, text, time: e.time });
  }
  for (const [k, list] of Object.entries(p.ratings ?? {})) for (const r of list)
    if (!(state.ratings[k] ??= []).some((x) => x.date === r.date)) state.ratings[k].push(r);
  if (p.goals) state.settings.goals = { ...state.settings.goals, ...p.goals };
  await save();
  return added;
}

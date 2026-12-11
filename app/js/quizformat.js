// The format quizzes travel in between Claude and this app.

export const quizPrompt = (course, count) => `I have attached the lecture slides for my course "${course.name}". Make multiple-choice practice questions from them for my quiz app.

Rules:
- Use only what is in the slides. Do not add facts from elsewhere.
- Group the questions by chapter${course.chapters.length ? `. Use these chapter names exactly where they match:\n${course.chapters.map((c) => `  - ${c.name}`).join('\n')}` : ', using the chapter names from the slides'}
- Write ${count} questions per chapter, spread over the whole chapter, testing understanding and not only definitions.
- Give every question exactly 4 options of similar length with one correct answer. No "all of the above" and no "none of the above".
- The app shuffles the options, so never refer to an option by its letter or position in the question or the explanation.
- Explain in one to three short sentences why the answer is right, based on the slides.
- In "source", name the file and slide number.
- Write in the language of the slides. Use plain text and Unicode symbols for formulas, no LaTeX.
- Check every answer against the slides before you reply.

Reply with only one JSON code block in exactly this form:
{
  "course": "${course.name.replace(/["\\]/g, '')}",
  "chapters": [
    {
      "name": "Chapter name",
      "questions": [
        {
          "question": "Question text",
          "options": ["First option", "Second option", "Third option", "Fourth option"],
          "answer": "The exact text of the correct option",
          "explanation": "Why this is right",
          "source": "Lecture 1, slide 12"
        }
      ]
    }
  ]
}`;

const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/** The first complete {...} block, so chat text around it does no harm. */
function firstObject(raw, from) {
  let depth = 0, quoted = false;
  for (let i = from; i < raw.length; i++) {
    const c = raw[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return raw.slice(from, i + 1);
  }
  throw new Error('cut off');
}

/** Accepts Claude's whole reply. Incomplete questions are counted and left out, never guessed. */
export function parseQuiz(raw) {
  const from = raw.indexOf('{');
  if (from < 0) throw new Error("There is no quiz in this text. Copy Claude's whole reply and try again.");
  let data;
  try { data = JSON.parse(firstObject(raw, from)); }
  catch { throw new Error('The quiz text is damaged or cut off. Ask Claude to send it again, with fewer chapters at a time if it is long.'); }
  if (!Array.isArray(data.chapters)) throw new Error('This text is not a quiz for this app. Use the copied instructions when you ask Claude.');
  const { chapters, total, skipped } = parseChapters(data.chapters);
  if (!total) throw new Error('No complete questions were found. Ask Claude to follow the copied instructions exactly.');
  return { course: text(data.course), chapters, total, skipped };
}

/** Checks every question. */
export function parseChapters(list) {
  let skipped = 0;
  const chapters = list.map((c, i) => ({
    name: text(c?.name) || `Chapter ${i + 1}`,
    questions: (Array.isArray(c?.questions) ? c.questions : []).flatMap((x) => {
      const q = text(x?.question), options = Array.isArray(x?.options) ? x.options.map(text) : [], right = text(x?.answer), explanation = text(x?.explanation);
      const answer = options.indexOf(right);
      const valid = q && explanation && answer >= 0 && options.length >= 2 && options.length <= 6 && options.every(Boolean) && new Set(options).size === options.length;
      if (!valid) { skipped++; return []; }
      return [{ q, options, answer, explanation, source: text(x.source) }];
    }),
  })).filter((c) => c.questions.length);
  return { chapters, total: chapters.reduce((n, c) => n + c.questions.length, 0), skipped };
}

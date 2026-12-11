# EMILE

A personal iPhone web app for sports, studying and a morning news briefing. No build step, no accounts, no running costs.

## Try it on this computer

```powershell
python scripts/serve.py
```

Then open http://localhost:8321.

## How it fits together

| Part | Where |
|---|---|
| The app (this folder is what gets published) | `app/` |
| Sports, charts and file import | `app/js/sports.js`, `charts.js`, `importers.js` |
| Weekly goals, streaks, tennis ranking and golf handicap | `app/js/goals.js` |
| Courses and quizzes | `app/js/study.js`, quiz format in `quizformat.js` |
| Exam planning | `app/js/plan.js` |
| Loading a study pack | `app/js/pack.js` |
| Building the study pack | `scripts/build_pack.py` |
| News feeds and how stories are chosen | `scripts/build_news.py` |
| Daily publishing on GitHub | `.github/workflows/publish.yml` |

- Activities, courses, questions and results are stored only on the device, in IndexedDB. Backups are made by hand in Settings.
- Anything in `app/` is public once published. Slides, quizzes and backups are kept out through `.gitignore`.
- The briefing uses the publishers' own summaries from their public feeds. Run `python scripts/build_news.py` to refresh it by hand.

## Study pack

Exam planning, courses and quiz questions are private, so they are not part of the published app. They sit in `quizzes/`, which stays on this computer:

- `planning.json`: courses, exam dates, planning, weekly goals and ratings
- `dse.txt`, `cf.txt`, `ml.txt`: the questions, each with its slide number (the position of the slide in the file)

Run `python scripts/build_pack.py` to turn them into `quizzes/EMILE-study-pack.json`, then load that file in the app under Settings. Loading a newer pack adds what is new and keeps your results. A question whose wording changed counts as new, so the old version stays too.

## Integrations

| Source | Status |
|---|---|
| Garmin `.fit` or `.zip`, including strength sets | Built, tested with sample files |
| Garmin and Strava activities `.csv` | Built, tested with sample files |
| Garmin automatic sync | Not built. Garmin's personal API refuses requests from web pages, so it needs a helper |
| Strava automatic sync | Not built. Strava's API requires a paid subscription |

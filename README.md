# Routine Tracker

**A daily tracker that shows how much you actually got done.**

**[Open the app →](https://alksndraa.github.io/Routine-Tracker/)** Best on iPhone: open it in Safari → Share → Add to Home Screen.

A one-page phone app for routines, books and an evening reflection. It works offline, needs no account, and keeps all data on the device. English by default.

**Product case:** the problem, MVP scope, results of a 38-day self-test, roadmap and key decisions are in [`product/`](product/README.md). I built this as Product Owner / Project Manager, with Claude (AI assistant) as the development team. The live backlog (user stories, estimates, status) is on the [Kanban board](https://github.com/users/alksndraa/projects/2/views/1).

<p>
  <img src="docs/home-light.png" width="260" alt="Home screen, light theme">
  <img src="docs/home-dark.png" width="260" alt="Home screen, dark theme">
  <img src="docs/month-light.png" width="260" alt="Monthly stats">
</p>

## Why

You're busy all day, and in the evening it still feels like you did nothing. To-do apps don't fix that: finished tasks disappear and progress stays invisible. Routine Tracker does the opposite: every action instantly moves a number or a bar.

- **Two taps at most** for any daily action: check off a routine, rate it, log something unplanned.
- **Everything at a glance:** the day's progress ring, now / next, checklist, books, reflection, month.
- **Nothing is required.** Skip the name, rating, note or photo, and the stats still work.
- **A gentle tone.** No red "overdue!": a skipped routine shows a neutral "+2 d" badge.

## Features

| Block | What it does |
|---|---|
| Header | Progress ring for the day: `done / total` and `+N unplanned` |
| Now / Next | Current and next block of today's schedule |
| Today's routines | Today's checklist by group. Tap = done, then ★1–5 for quality |
| Unplanned | "＋ Add activity" → tap a category. Works for yesterday too, name optional |
| Books | Enter the page you're on; % and pages left are calculated for you |
| Evening reflection | Mood, energy, a note (dictation works), up to 4 photos |
| My month | Things done, pages read, average mood, a mood and energy chart, photo gallery |
| This month | Per routine: `actual / target · ★ average quality` |

Routines come in two kinds:
- **`days`**: on certain weekdays, e.g. workouts on Tue, Thu, Sat;
- **`every`**: every N days since it was last done, e.g. change the bedding every 7 days. Once checked off it disappears and comes back after N days.

## Quick start in 5 minutes

1. Click **Fork** at the top of this page (or **Use this template**).
2. In your copy open **Settings → Pages**. Under **Source** pick `Deploy from a branch`, branch `main`, folder `/ (root)`, and click **Save**.
3. In 1–2 minutes the site is live at `https://<your-username>.github.io/<repo-name>/`.
4. On iPhone open that address in **Safari** → Share → **Add to Home Screen**. The app opens full screen and works without internet.
5. Open ⚙️ to set up your own routines and books, or edit `config.js` (see below).

To run it on a computer: `python3 -m http.server 8000` in the project folder, then open `http://localhost:8000`.

## Configuration

### In the app
⚙️ → **Settings**: add and edit routines, books, "Unplanned" categories, groups, the regular-day schedule, theme, language and reflection time. No code needed.

### In `config.js`
The only file you need to edit. Example routines:

```js
"routines": [
  { "id": "workout", "name": "Workout",        "group": "Fitness", "days": [2, 4, 6] },        // Tue, Thu, Sat (0 = Sunday)
  { "id": "walk",    "name": "40-minute walk", "group": "Fitness", "days": [0,1,2,3,4,5,6] },
  { "id": "bedding", "name": "Change bedding", "group": "Home",    "every": 7 },               // every 7 days
  { "id": "fridge",  "name": "Clear out the fridge", "group": "Home", "every": 30, "desc": "Check expiry dates" }
]
```

Optional routine fields: `desc`, `order`, `target` (monthly goal; calculated if omitted), `from` (hide until a `YYYY-MM-DD` date).

An "Unplanned" category can count towards a routine, so an unscheduled workout still counts for "Workout":

```js
{ "label": "🏋️ Workout", "group": "Fitness", "routineId": "workout" }
```

Schedule: `default` is the regular day, `byWeekday` replaces it on a given weekday, `overrides` adds or changes single blocks on a specific date.

**What happens when you edit the file.** On the next launch the app picks up new and changed items. Check-offs, pages read and reflections stay. Edits made in the app's Settings are not overwritten unless the same item also changes in `config.js`. ⚙️ → **Download config.js** saves your current setup as a file you can commit to the repo.

## Privacy

- Data lives **only on your device** (IndexedDB in the browser). No server, no account.
- No analytics, tracking or third-party requests: every file is in this repo.
- **Backup:** ⚙️ → **Export JSON** (photos included). **Import JSON** on another device restores everything. Back up at least weekly: removing the app from your iPhone or clearing Safari data deletes your records.

## Structure

```
index.html        page
styles.css        styles, light and dark theme
app.js            screen logic, settings, export/import
db.js             dependency-free IndexedDB wrapper
config.js         your routines, books, categories, schedule
demo.js           demo data for testing
i18n/en.js, uk.js UI text (see below)
manifest.json     PWA: name and icons for the home screen
sw.js             service worker: offline mode
icons/            app icons
docs/             screenshots for this README
```

No frameworks and no build step: the files are served as they are.

**`i18n/`** (short for "internationalization": 18 letters between the i and the n) holds the interface text, one file per language. To change a label, edit it there instead of `app.js`. To add a language, copy `en.js` to `<code>.js`, translate the values, add a `<script>` tag in `index.html`, and pick it in Settings → Language. Missing strings fall back to English.

### For development
- Add `?date=2027-01-08&time=21:30` to the address to fake "today" and "now", which is handy for testing `every` routines and the evening highlight.
- ⚙️ → For testing → **Fill the month with demo data**.
- Bump `VERSION` in `sw.js` after changing the list of files.

## Roadmap

Based on the 38-day self-test (details in [`product/`](product/README.md)). Live status is on the [Kanban board](https://github.com/users/alksndraa/projects/2/views/1).

- **Next (v1.1):** pause or archive routines, with a gentle "still realistic?" prompt; weekly targets ("3× a week") for fixed routines; the evening reflection as one concept, not a block plus a routine; a backup reminder.
- **Next (v1.2), calendar module:** `.ics` export with recurring events, flexible reminders (snooze, reschedule, per-routine time), then Google Calendar sync.
- **Later:** **Pomodoro timer** linked to routines (time spent on work, study and courses); optional daily affirmations written on the user's request; voice input ("I just did X"); time per activity; a monthly review compared with the previous month; sync between devices.

## Contributing

Issues and pull requests are welcome. Translations are the easiest place to start (see `i18n/` above).

## License

[MIT](LICENSE)

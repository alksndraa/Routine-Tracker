// Routine Tracker config.
// Routines, books, "Unplanned" categories and the daily schedule live here. No code changes needed.
// After editing this file, open the app: new and changed items are picked up,
// while check-offs, pages read and reflections are kept.
// You can edit the same things in the app: ⚙️ → Settings → "Download config.js".
//
// A routine has either "days" (weekdays, 0 = Sunday) or "every" (every N days since it was last done).
// Optional: "desc", "order", "target" (monthly goal), "from" (hide until date YYYY-MM-DD).
window.APP_CONFIG = {
  "locale": "en",
  "weekStartsOn": 1,
  "reflectionHour": 21,
  "modules": { "calendar": false, "affirmations": false },

  "groups": ["Day", "Home", "Fitness", "Learning"],

  "routines": [
    { "id": "read-am", "name": "Morning reading, 30 min", "group": "Learning", "days": [0, 1, 2, 3, 4, 5, 6] },
    { "id": "workout", "name": "Workout",                 "group": "Fitness",  "days": [2, 4, 6] },
    { "id": "walk",    "name": "40-minute walk",          "group": "Fitness",  "days": [0, 1, 2, 3, 4, 5, 6] },
    { "id": "vacuum",  "name": "Vacuum",                  "group": "Home",     "every": 2 },
    { "id": "towels",  "name": "Change towels",           "group": "Home",     "every": 4 },
    { "id": "bedding", "name": "Change bedding",          "group": "Home",     "every": 7 },
    { "id": "fridge",  "name": "Clear out the fridge",    "group": "Home",     "every": 30 }
  ],

  "extraCategories": [
    { "label": "🏋️ Workout",  "group": "Fitness",  "routineId": "workout" },
    { "label": "🚶 Walk",     "group": "Fitness",  "routineId": "walk" },
    { "label": "📖 Reading",  "group": "Learning" },
    { "label": "🎓 Learning", "group": "Learning" },
    { "label": "🧹 Home",     "group": "Home" },
    { "label": "✨ Other",    "group": "Other" }
  ],

  "books": [
    { "id": "b1", "title": "A book on habits", "kind": "Morning, non-fiction", "total": 300, "read": 0 },
    { "id": "b2", "title": "A novel",          "kind": "Evening, fiction",     "total": 420, "read": 0 }
  ],

  "schedule": {
    "default": [
      ["08:00", "Wake up and breakfast"],
      ["09:00", "Morning reading"],
      ["09:30", "Work / study"],
      ["13:00", "Lunch"],
      ["14:00", "Work / study"],
      ["19:00", "Dinner"],
      ["21:00", "Evening reflection"],
      ["23:00", "Sleep"]
    ],
    "byWeekday": {
      "6": [["10:00", "Day off"]],
      "0": [["10:00", "Day off"], ["21:00", "Evening reflection"]]
    },
    "overrides": {
      "2027-01-15": [["19:00", "Dinner with friends"]]
    }
  },

  "monthStats": ["total", "byGroup", "pages", "avgMood"]
};

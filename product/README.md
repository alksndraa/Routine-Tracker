# Product case: Routine Tracker

**I used a personal prototype for 38 days, turned what I learned into a spec, and shipped v1 as an open-source PWA.**

| | |
|---|---|
| **My role** | Product Owner / Project Manager: problem, spec, backlog and priorities, acceptance of every increment, release decisions, self-testing |
| **Development** | Claude (AI assistant) as the dev team. It proposed and built; I decided and accepted. No commit or repo change happened without my approval |
| **Timeline** | v0 prototype 24 Nov 2026 → spec 11 Dec → v1 released 28 Dec 2026 |

## Problem

Too many tools for tracking and no single system. Finished tasks disappear, calendar events pass without a record, and domestic work leaves no trace. By evening it feels like *"I haven't done anything."* Logging also takes too much effort, so people stop doing it.

**For whom:** people with low "activation energy" for tracking. If logging takes more than two taps, it doesn't happen. *Source: my own experience, so treated as a hypothesis, not validated research.*

## MVP scope (MoSCoW)

- **Must:** check off routines in ≤ 2 taps; weekday and every-N-days schedules; live progress ring; custom items without code; offline with local data and JSON backup; mood and energy reflection.
- **Should:** book progress by page; unplanned activities; monthly stats; note and photos; settings screen.
- **Could:** 1–5 quality rating; now / next schedule; Ukrainian translation.
- **Won't in v1:** calendar reminders, affirmations, Pomodoro, device sync. **Never:** analytics.

## Results: 38-day self-test of v0 (n = 1)

| Metric | Result |
|---|---|
| Active days | **28 of 38 (73.7%)**, longest streak 8 days |
| "Every N days" chores | **51%** done; 77% of them late, but done |
| Fixed-weekday routines | **18%** done |
| Reading | **439 pages**, 2 books finished |
| Evening reflection | on **50%** of active days |
| Unplanned activities | **2** in 30 days |
| Self-report | The "did nothing" feeling is *a bit better*, especially with reading |

**What I learned:**
1. Interval chores with a gentle "+2 d" badge work; rigid weekday plans don't.
2. Routines that stop being realistic stay on the list and nothing flags them (one stayed daily at 2.6% for 23 days).
3. Reminders at fixed times get ignored if they can't be moved or snoozed (morning reading: 5.3%).
4. The "Unplanned" feature, central to the problem, is barely used: the biggest open question.

## Roadmap

- **Now (v1):** core tracker, offline PWA, settings, backup. Open item: real-iPhone test.
- **Next (v1.1, from the self-test):** pause or archive routines with a "still realistic?" prompt; weekly targets ("3× a week"); reflection as one concept, not a block plus a routine; research why "Unplanned" goes unused; backup reminder.
- **Next (v1.2):** calendar module with **flexible reminders** (snooze, reschedule, per-routine time).
- **Later:** Pomodoro timer, optional AI-generated affirmations, validating the persona with 3–5 other users.

## Key decisions

| Decision | Why |
|---|---|
| Static site, no backend, no account | Free to host and fork; no server holds personal data |
| No analytics, ever | Privacy; success is measured from the user's own export and self-report |
| Gentle lateness ("+2 d", never red) | Guilt makes people drop tools; late chores still got done |
| Book input "I'm on page", not "pages read" | A +168 entry error in v0 showed counting pages is error-prone |
| Every GitHub change needs PO approval | Accountability; came from a v0 incident where calendar blocks were deleted before approval |

## Delivery and quality

Built in 10 increments, each one a working version accepted before the next began. **38 automated checks** cover every acceptance criterion in the spec, including offline mode, data surviving a reload, export/import restoring everything, AA contrast in both themes and an `aria-label` on every button.

**Risks:** data lives only on the device (mitigated by JSON backup; backup reminder planned); tests ran in Chromium at iPhone size, so the real-Safari test is still open.

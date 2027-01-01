# UIU Academic Toolkit

Student tools for United International University (UIU), live at
**https://mainuddinshakib05-png.github.io/cgpa/**

## UIU Bus Tracking

Live map with two verified options: bus drivers share live location with an admin-issued driver code (checked on the server), and students share live location after a UIU student ID check. Students see each bus position, speed, distance and ETA to them and to UIU campus, with a Google Maps link. Locations show only while fresh (<2 minutes) and stop anytime.

## Tools

- **CGPA Calculator** — semester CGPA, retakes, upgraded overall CGPA,
  target-CGPA / graduation planner, semester history with trend chart,
  a Marks → Grade predictor, a target/graduation planner, semester
  history, and paste-a-course-list import. Entries auto-save
  on your own device.
- **Assignment Cover Generator** — Assignment / Lab Report / Project
  Report / Internship Report / Term Paper, normal and attractive styles,
  auto-saved details, word counter, APA reference generator, print or save as PDF (A4).
- **Smart Class Routine Planner** — pick courses and preferred faculty,
  get conflict-free routine options, or build your own weekly routine
  manually with conflict warnings. The semester routine is published
  by the admin (see `SETUP.md`).
- **Exam & Assignment Reminders** — deadline reminders with countdowns
  and custom notification times, a Pomodoro focus timer, flashcards,
  an exam study planner, and auto-saved quick notes,
  stored in your browser.
- **UIU Link Hub** — official UIU portals, departments, library and
  career links in one place, with search, favorites, and your own
  custom links saved on your device.
- **Game Zone** — 10 mini-games for a quick study break.

Your data can be backed up to a file and restored on another device
from the home page. The site is also installable (PWA) and keeps a cached copy for offline
use; online it always loads the newest version first.

## Notes

- CGPA, cover, reminder, and history data stay in your browser
  (`localStorage`) — nothing is uploaded.
- The routine planner and admin dashboard use Supabase; setup steps are
  in [`SETUP.md`](SETUP.md). Never put a secret/service-role key or an
  admin password in website code.

# UIU Academic Toolkit

Student tools for United International University (UIU), live at
**https://mainuddinshakib05-png.github.io/cgpa/**

## Tools

- **CGPA Calculator** — semester CGPA, retakes, upgraded overall CGPA,
  target-CGPA / graduation planner, semester history with trend chart,
  a Marks → Grade predictor, an Attendance Calculator, a Final Exam
  Marks Needed planner, and paste-a-course-list import. Entries auto-save
  on your own device.
- **Assignment Cover Generator** — Assignment / Lab Report / Project
  Report / Internship Report / Term Paper, normal and attractive styles,
  auto-saved details, word counter, print or save as PDF (A4).
- **Smart Class Routine Planner** — pick courses and preferred faculty,
  get conflict-free routine options. The semester routine is published
  by the admin (see `SETUP.md`).
- **Exam & Assignment Reminders** — deadline reminders with countdowns
  and custom notification times, a Pomodoro focus timer, and flashcards,
  stored in your browser.
- **Game Zone** — 10 mini-games for a quick study break.

The site is also installable (PWA) and keeps a cached copy for offline
use; online it always loads the newest version first.

## Notes

- CGPA, cover, reminder, and history data stay in your browser
  (`localStorage`) — nothing is uploaded.
- The routine planner and admin dashboard use Supabase; setup steps are
  in [`SETUP.md`](SETUP.md). Never put a secret/service-role key or an
  admin password in website code.

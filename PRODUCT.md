# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
A fourth-year software engineering student at Braude College (the builder is the first user). Works mostly at a desktop computer after classes and on free mornings; mobile is secondary but must work. Job: decide what to work on this week, never miss a deadline or quiz, and keep up with optional practice sheets before exams.

## Product Purpose
"הסמסטר שלי": a Hebrew, RTL semester CRM where the course is the record. Success test: the student opens the app, understands within seconds what to do this week, and reaches the right course or assignment in Moodle in one click. It is also a portfolio project for Full-Stack/Backend interviews, so every technical decision must be professional, documented and explainable.

## Positioning
Moodle (assignments, quizzes) and the Yedion / "תחנת המידע" (lessons, exams, holidays, semester dates) are synced automatically into one place, matched per course, next to the student's own progress on practice sheets that appear nowhere else.

## Operating Context
- Sources: Moodle iCal export (`moodle27.braude.ac.il`) and the Yedion personal calendar (`info.braude.ac.il`), pasted once, stored encrypted, synced every 3h / 6h.
- Weekly rhythm: open assignments grouped overdue / today / this week (Asia/Jerusalem, week starts Sunday); exams and moed A as the long-term anchor.
- Reminders only when the student falls behind, especially near the end of the semester.

## Capabilities and Constraints
- Statuses: `לא התחלתי`, `בעבודה`, `סומנה כהושלמה`; `עבר המועד, לא סומנה` is computed. "הוגשה ב־Moodle" is never claimed (no authoritative source).
- Synced due dates are read-only ("לפי Moodle"); manual items are marked "מועד ידני" and editable.
- No time estimates (decided 2026-12-01); weekly planning assigns days and hours only.
- Course states: `דורש תשומת לב` (an item due today or overdue) and `בקצב`. A third state, `מאחור בתרגולים`, was removed; see `GLOSSARY.md`.
- Stack is fixed: Next.js App Router, Supabase (RLS), Tailwind, Vitest, Playwright.
- V2 features are out of scope.

## Brand Commitments
- Hebrew UI, full RTL, IBM Plex Sans Hebrew.
- Status never conveyed by color alone; each course has an identifying color dot.
- Apple-style materials over a subtle blue–teal gradient; two warning colors (red = overdue, orange = behind on practice), always with text. Motion per Emil Kowalski's principles (see ADR-0007).

## Evidence on Hand
- Real sanitized exports: `fixtures/moodle/2026-11-29.ics`, `fixtures/yedion/2026-12-01.ics` (lecturer names fictitious).
- Product spec: `docs/product-spec.md`; design: `docs/superpowers/specs/2026-11-30-hasemester-design.md`; ADRs in `docs/decisions/`.
- No testimonials, other users, or usage data exist; do not fabricate them.

## Product Principles
1. What to do this week must be obvious within seconds.
2. Never remove or change the student's data silently; synced data shows when it was last updated.
3. Remind only when behind, never on every item.
4. Every decision must be explainable in an interview.

## Accessibility & Inclusion
WCAG AA: 4.5:1 text contrast, 44px targets, full keyboard use with visible focus, skip link, `bdi`/`dir="auto"` for mixed Hebrew–English names, reduced-motion and reduced-transparency respected.

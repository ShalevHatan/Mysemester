# My Semester (הסמסטר שלי)

A personal dashboard for a university semester, in Hebrew and right-to-left: it pulls assignments from Moodle and classes and exams from the college calendar, and answers one question, "what do I do this week?" It is built like a CRM: every course is a record with its tasks, notes, activity log and reports.

**[Live site](https://mysemester-iota.vercel.app)** · **[Try the demo, no sign-up](https://mysemester-iota.vercel.app/demo)**

![A 20-second tour: deadlines from three places land in one weekly list](docs/media/promo.gif)

![Home: this week's tasks and study plan](docs/screenshots/home-desktop.png)

## Why I built it

I'm a fourth-year software engineering student, and my deadlines lived in three places: Moodle, the college's schedule system, and my head. I built the tool I wanted and I use it every week, with my real data. It is also where I practiced building a full product end to end: database, sync, security, tests and deployment.

## What it does

- **My week:** overdue, today and this week in one list. Each item links to its page in Moodle, and marking it done can be undone.
- **Automatic sync:** assignments and quizzes from Moodle, classes and exams from the college calendar, both through private iCal links.
- **Course page:** days until the exam, open tasks and practice sheets in one list, notes and an activity log.
- **Weekly calendar:** classes, exams, planned study time and recurring busy blocks, with overlap checks.
- **Reminders and reports:** reminders only when something is falling behind (in the app and by Web Push), and printable course and semester reports.
- **Privacy:** full account deletion, and a demo account with made-up data that deletes itself after 24 hours.

<table><tr>
<td><img src="docs/screenshots/course-desktop.png" alt="Course page: exam countdown, tasks, notes" width="420"></td>
<td><img src="docs/screenshots/calendar-desktop.png" alt="Weekly calendar" width="420"></td>
</tr></table>

## Tech stack

- **App:** Next.js 16 (App Router, React Server Components, Server Actions), React 19, TypeScript, Tailwind CSS 4
- **Data:** Supabase: Postgres with row-level security, Auth (Google sign-in, anonymous demo), pg_cron
- **Hosting:** Vercel
- **Tests:** Vitest, pgTAP, Playwright with axe
- **CI:** GitHub Actions

## Engineering highlights

- **Data isolation is enforced by the database.** Every table has row-level security, and foreign keys include the user id, so a row cannot point at another user's data even if a policy is wrong. A test over the Postgres catalog fails when a new table is added without protection. ([ADR-0001](docs/decisions/0001-architecture.md))
- **A sync pipeline that is safe to rerun.** Calendar links are fetched only from allowlisted hosts, without following redirects (SSRF protection), and are stored encrypted with AES-256-GCM. A sync never overwrites fields the student edited, and items that disappear upstream are flagged, not deleted. ([ADR-0004](docs/decisions/0004-sync-pipeline.md))
- **Time is handled on purpose.** "Today" and "this week" are computed in Jerusalem time, with the week starting on Sunday. Recurring blocks are stored as local time, so they stay put across daylight-saving changes. ([ADR-0009](docs/decisions/0009-calendar-local-time-and-overlaps.md))
- **Security starts from a written threat model.** A per-request CSP nonce with no inline scripts, least-privilege grants checked by a test, row caps per user, and logs that go through an allowlist of keys so links and tokens never reach them. ([ADR-0015](docs/decisions/0015-threat-model-and-hardening.md))
- **Four layers of tests, all in CI.** About 490 unit tests on pure domain logic, 551 pgTAP assertions on the database (two users per table), 41 integration tests against a local Supabase, and about 80 Playwright tests, with axe accessibility checks at desktop and phone widths. ([ADR-0002](docs/decisions/0002-local-supabase.md))

## Architecture

```mermaid
flowchart LR
  UI["Browser<br/>Server Components + Server Actions"]
  subgraph Next["Next.js on Vercel"]
    Pages["Pages"]
    Domain["Domain logic<br/>pure functions"]
    Sync["Sync<br/>fetch, parse, apply"]
  end
  subgraph Supabase
    PG[("Postgres<br/>RLS on every table")]
    Cron["pg_cron"]
  end
  Sources["Moodle + college calendar<br/>iCal"]

  UI --> Pages --> Domain
  Pages -->|"user's own session"| PG
  Cron -->|"scheduled, with a secret"| Sync
  Sync -->|"allowlisted fetch"| Sources
  Sync -->|"service role"| PG
```

Everything is TypeScript in one repository. Every read and write by a student goes through their own session, so row-level security applies each time. The service-role key is allowed in four folders only (sync, cron routes, account deletion, demo), and a lint rule enforces it. Calculations such as statuses, course state and reminders are pure functions that take the current time as a parameter.

## Run it locally

Requires Node 22 or newer and Docker.

```bash
npm ci
npx supabase start
npm run db:env
npm run dev
```

The app runs at http://localhost:3000. Without Google OAuth set up, enter through `/demo`. Tests run on a second, separate Supabase stack so they never touch development data: `npm run db:test:start && npm run db:test:env`, then `npm test`, `npm run test:db`, `npm run test:integration` and `npm run test:e2e`.

## How I worked with AI

The product spec, the architecture decisions and the acceptance of every stage are mine. The code was written together with Claude Code: a short plan before each stage, and a failing test before each change. What I did not take on trust: Moodle and calendar behavior (checked against real exports), data isolation (pgTAP with two users on every table), and accessibility (axe on every page).

## More

- [Product spec](docs/product-spec.md) (Hebrew)
- [Architecture decision records](docs/decisions/README.md) (Hebrew), 15 so far

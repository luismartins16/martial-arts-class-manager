# Martial Arts Class Manager

A Brazilian Jiu-Jitsu instructor needs to take attendance and score technique before the next class starts, sometimes without reception. This local demo adapts a personal teaching tool that replaced a spreadsheet workflow. The instructor defined the requirements and used the original application in class. AI tools, including Codex, assisted substantially with design, implementation, debugging, tests and preparation of this edition.

**Try it locally** with Node.js 24.11 or later and npm 11. From the repository root run

```sh
npm ci --ignore-scripts
npm run demo
```

Open the loopback address printed by Vite. No account, API key or database server is needed. The Portuguese interface starts with 18 fictional athletes, 26 completed classes and one open roll call. Open **Aulas**, choose the open session, record attendance and refresh. **Repor demo** restores the example data.

![Dashboard with fictional metrics](docs/images/dashboard.png)

[Profiles](docs/images/students.png) · [Roll call](docs/images/classes.png) · [Calendar](docs/images/calendar.png) · [Walkthrough and mobile setup](docs/DEMO.md)

## Architecture and trade-offs

| Component | What runs here | Design decision |
| --- | --- | --- |
| React Native, Expo SDK 54, TypeScript | Local SQLite, class calendar, attendance, assessments, interval timer | One queue coordinates writes and transactions while the phone is offline. |
| React and Vite | Dashboard, profiles, history, roll call, CSV and JSON | A browser adapter replaces the hosted runtime. Changes persist in this browser origin. |
| PostgreSQL | Optional standalone schema and policy tests | Evaluate teacher access and stale profile writes independently of the UI. |

The personal deployment used Supabase Auth and a shared database. This edition has **two separate local stores**. It ships no remote client or credential fallback. Reconciliation runs in tests against a synthetic replica. A browser refresh requires the local server. Competition, inventory and promotion rules are planning prototypes with session-only changes.

## Explore the code

- [Class repository](apps/mobile/src/data/repositories/sessionRepository.ts) creates a roster transactionally. An unanswered entry stays distinct from a recorded absence.
- [Metrics](apps/mobile/src/data/repositories/studentRepository.ts) count completed, answered classes and average scores only for present athletes. A missing score is distinct from zero.
- [Queue](apps/mobile/src/data/database/serializedDatabase.ts) and [regression test](apps/mobile/src/data/database/serializedDatabase.test.ts) cover competing SQLite writers and recovery after rollback.
- [Interval timer](apps/mobile/src/domain/fightTimer.ts) derives phase transitions from timestamps, including elapsed time while suspended.
- [Reconciliation](apps/mobile/src/services/supabase/reconcileProfiles.ts) and [policy](apps/mobile/src/services/supabase/studentSyncDecision.ts) preserve pending edits for review when versions diverge.
- [Browser data adapter](apps/web/app/lib/store.ts) implements the local demo. [Roster editor](apps/web/app/components/SessionRosterEditor.tsx) separates drafts from saved values.
- [Database and ER diagram](docs/DATABASE.md) · [Synchronization](docs/SYNCHRONIZATION.md) · [Privacy and boundaries](docs/PRIVACY.md)

## Verification

Run `npm run check` for both TypeScript projects, Vitest and the web build. Run `npm run bundle` for the Expo Android export. See [database tests](docs/DATABASE.md) for a separate, disposable PostgreSQL exercise.

The preparation run passed 69 tests across 14 files, the web build and Android JavaScript export on Windows with Node 24.11. Chrome exercised edit, reload and reset. PostgreSQL 18 exercised database roles with simulated identity. Physical device behavior, a native APK and hosted authentication were outside this run. The figures in the screenshots describe synthetic fixtures only.

The [Expo template notice](apps/mobile/LICENSE) applies to the upstream template. No project-wide license has been selected.

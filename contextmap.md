# Context map

Read AGENTS.md for stable rules and current.md for today's state. Use this index to
load only the selected module and its tests; consult historical plans on demand.

## Project navigation

| Resource | Exact paths | Purpose |
|---|---|---|
| Operator and agent entry | README.md; AGENTS.md; CLAUDE.md | Setup, stable rules, Claude import |
| Current state and history | current.md; decisions.md | Snapshot; decisions/failures/handoffs |
| Dependencies and checks | package.json; package-lock.json; tsconfig.json; vitest.config.ts | ESM dependencies, strict build, Node test discovery |
| Composition and config | src/main.ts; src/config.ts; tests/config.test.ts | CLI dispatch, HTTP/service wiring, validated environment |
| Installer and password CLI | src/install-service.ts; src/cli/set-password.ts; tests/install-service.test.ts; tests/auth/password.test.ts | systemd env/unit installation, password hashing/CLI tests |
| Domain types and validation | src/domain/types.ts; src/domain/validate.ts; tests/domain/validate.test.ts | Five statuses, four cycles, form validation |
| Dates and money | src/domain/dates.ts; src/domain/money.ts; tests/domain/dates.test.ts; tests/domain/money.test.ts | Calendar arithmetic, anchors, normalized costs |
| Reminder rules | src/domain/plan.ts; tests/domain/plan.test.ts | Pure action planning, trials, pauses and resume dates |
| SQLite | src/db/open.ts; src/db/migrations.ts; src/db/repo.ts; tests/db/repo.test.ts | WAL, versioned migrations, repository, deduplication |
| Authentication | src/auth/password.ts; src/auth/sessions.ts; src/auth/throttle.ts; src/auth/guard.ts | scrypt, hashed session tokens, throttle, origin/auth middleware |
| Auth tests | tests/auth/password.test.ts; tests/auth/sessions.test.ts; tests/auth/throttle.test.ts; tests/web/auth.test.ts | CLI/hash, expiry/revocation, throttle, protected routes |
| Reminder execution | src/service/runner.ts; src/service/notifier.ts; src/service/scheduler.ts; tests/service/runner.test.ts; tests/service/notifier.test.ts | Serialized hourly checks, retries, notify-send and SMTP |
| HTTP/forms | src/web/app.tsx; src/web/views.tsx; tests/web/app.test.ts | Routes, escaped Hono JSX, forms/settings/login |
| Dashboard and totals | src/web/dashboard.tsx; src/web/summary.ts; tests/web/dashboard.test.ts; tests/web/summary.test.ts | Cards, status rows, categories and upcoming bills |
| Browser enhancement/theme | src/web/client.ts; src/web/style.css.ts; tests/web/dashboard.test.ts; tests/web/app.test.ts | Filters, search, sort, period/theme, shared controls |
| Original design and plan | docs/superpowers/specs/2026-11-28-subscription-tracker-design.md; docs/superpowers/plans/2026-11-28-subscription-tracker.md | v1 constraints and review focus |
| Server redesign | docs/superpowers/specs/2026-11-29-server-redesign-design.md; docs/superpowers/plans/2026-11-29-server-redesign.md | v2 statuses, login, SMTP, redesign; draft header differs from Linear approval |
| Task system | .beads/; .agents/skills/beads/SKILL.md | Use bd CLI; never edit its database/export manually |
| Generated local artifacts | dist/; node_modules/ | Ignored; may be stale; never use as source of truth |

Source flow: main → config/db/auth → web + scheduler → runner → pure domain plan →
notifier/repository. UI renders server-side; client.ts exports browser script text.
There is no separate SPA bundle or configured linter/CI workflow in this checkout.
Shared automation policy belongs to the sibling contract-master repository; dispatched
work must use the task's verified bundle, not that mutable sibling path.

## Module quality grades

Initial qualitative grades, dated 2026-12-04; not coverage percentages or security
certification. B = implemented with targeted passing tests; C = incomplete independent
runtime evidence; blocked = current environment prevents verification. No A grades
until all relevant gates and runtime checks are independently evidenced.

| Module | Grade | Evidence / limitation |
|---|---|---|
| Domain | B | Date, money, validation and planner suites pass locally |
| Storage | B | Repo, migration upgrade and persistence tests pass locally |
| Auth | B | Password, session, throttle and HTTP auth suites pass; tunnel not checked |
| Web/dashboard | B | App, summary and dashboard suites pass; no fresh visual/browser acceptance |
| Reminder service | B | Runner and notifier suites pass in clean offline-installed copy; real delivery not run |
| Config/installer/entry | C | Config and installer suites pass; live service/startup/shutdown not exercised |
| Repository verification | B | Clean-copy 16 suites / 207 tests, typecheck and build pass; existing checkout dependencies remain stale |

Refresh grades only with dated evidence; navigate to the specific test suite before
changing behavior. Missing direct scheduler/entrypoint suites are an evidence limit,
not authorization to expand the current task.

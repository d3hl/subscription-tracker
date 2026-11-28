# Subscription Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local, single-user subscription tracker: a web dashboard showing monthly spend and upcoming renewals, plus a background service that sends desktop notifications before each renewal/expiry.

**Architecture:** One Node.js process. Pure domain logic (dates, money, reminder planning) sits under `src/domain`, with SQLite storage in `src/db`, a reminder runner and scheduler in `src/service`, and Hono server-rendered pages in `src/web`. `src/main.ts` wires them together and runs as a systemd user service.

**Tech Stack:** Node.js ≥ 22, TypeScript (ESM, strict), Hono + `@hono/node-server` + `hono/jsx`, `better-sqlite3`, Vitest, `notify-send`.

**Spec:** `docs/superpowers/specs/2026-11-28-subscription-tracker-design.md`

## Global Constraints

- Node.js 22 LTS or newer; TypeScript `strict: true`; `"type": "module"`.
- HTTP server binds `127.0.0.1` only, port `4317` (override with env `SUBTRACK_PORT`).
- DB file: `$XDG_DATA_HOME/subtrack/subtrack.db`, default `~/.local/share/subtrack/subtrack.db` (override with env `SUBTRACK_DB`).
- Money is integer cents everywhere; never store or sum floats. Display with 2 decimals.
- Cycles are exactly `weekly | monthly | quarterly | yearly`. Statuses are exactly `active | cancelled | expired`.
- Dates are local calendar dates, as `YYYY-MM-DD` strings. "Today" comes from local time, never `toISOString()`.
- Default `reminder_days` = 3. Quiet hours: notifications are sent only when the local hour is in `[9, 21)`.
- Notifications: `notify-send --urgency=critical --expire-time=0 --app-name=subtrack <title> <body>`.
- Reminder check runs at startup and every 60 minutes.
- One currency for the whole app (a symbol in settings, default `$`).
- No accounts, sync, multi-currency, imports or phone reminders (spec non-goals).

## Review Focus

1. **Month-end anchoring:** a monthly plan due 31 Jan goes to 28/29 Feb and then to **31 Mar**, not 28 Mar. The plan keeps an `anchorDay` for this (Task 1 test).
2. **Price input:** `"15.99"`, `"15,99"` and `"15"` all parse to 1599/1599/1500 cents. `"0"`, `"-1"`, `"15.999"` and `"abc"` are rejected with a message (Task 3 test).
3. **notify-send failure** (binary missing, no DBus in the service environment): nothing is recorded as sent, and that subscription is not rolled or expired, so the next check retries the same reminder (Task 4 test).
4. **Duplicates:** a restart or an overlapping check never re-sends a reminder already sent for the same (subscription, due date) (Task 4 test).
5. **Local date near midnight:** at 00:30 local time in UTC+7, `todayLocal` returns the local date, not yesterday's UTC date (Task 1 test).

---

### Task 1: Project scaffold, dates and money

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/domain/types.ts`, `src/domain/dates.ts`, `src/domain/money.ts`
- Test: `tests/domain/dates.test.ts`, `tests/domain/money.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type Cycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  export type Status = 'active' | 'cancelled' | 'expired';
  export const CYCLES: readonly Cycle[];
  export interface Subscription {
    id: number; name: string; priceCents: number; cycle: Cycle;
    nextDate: string; anchorDay: number; autoRenews: boolean;
    reminderDays: number; category: string | null; notes: string | null;
    status: Status; createdAt: string; updatedAt: string;
  }
  export interface Settings { currencySymbol: string; defaultReminderDays: number }
  ```
- Produces (`dates.ts`): `todayLocal(now: Date): string`, `addDays(date: string, n: number): string`, `daysBetween(from: string, to: string): number` (to − from, whole days), `advance(date: string, cycle: Cycle, k: number, anchorDay: number): string`, `formatShort(date: string): string` (→ `"10 Dec"`).
- Produces (`money.ts`): `monthlyCents(priceCents: number, cycle: Cycle): number` (unrounded), `formatMoney(cents: number, symbol: string): string` (rounds to the nearest cent, e.g. `"$15.99"`).

- [ ] **Step 1: Scaffold.** Run `git init`, then create `package.json` with scripts `build: tsc`, `start: node dist/main.js`, `dev: tsx src/main.ts`, `test: vitest run`. Dependencies: `hono`, `@hono/node-server`, `better-sqlite3`. Dev dependencies: `typescript`, `tsx`, `vitest`, `@types/node`, `@types/better-sqlite3`. In `tsconfig.json` set `strict`, `module/moduleResolution: NodeNext`, `target: ES2022`, `jsx: react-jsx`, `jsxImportSource: hono/jsx`, `outDir: dist`, `rootDir: src`. `.gitignore` has `node_modules`, `dist`, `*.db`. Run `npm install`.
- [ ] **Step 2: Write failing tests.**
  ```ts
  // dates.test.ts
  advance('2026-01-31','monthly',1,31) === '2026-02-28'
  advance('2026-01-31','monthly',2,31) === '2026-03-31'
  advance('2028-01-31','monthly',1,31) === '2028-02-29'
  advance('2028-02-29','yearly',1,29) === '2029-02-28'
  advance('2026-12-10','weekly',2,10) === '2026-12-24'
  advance('2026-11-30','quarterly',1,30) === '2027-02-28'
  daysBetween('2026-12-07','2026-12-10') === 3
  addDays('2026-12-31',1) === '2027-01-01'
  formatShort('2026-12-10') === '10 Dec'
  // run with process.env.TZ = 'Asia/Ho_Chi_Minh' set in the test file before imports:
  todayLocal(new Date('2026-11-27T17:30:00Z')) === '2026-11-28'
  // money.test.ts
  monthlyCents(1200,'yearly') === 100
  monthlyCents(300,'quarterly') === 100
  formatMoney(monthlyCents(1000,'weekly'),'$') === '$43.33'
  formatMoney(1599,'€') === '€15.99'
  ```
  Weekly `advance` adds 7·k days and ignores `anchorDay`. Monthly, quarterly and yearly add 1/3/12 months·k to the *original* date's month, then use `min(anchorDay, daysInMonth)`.
- [ ] **Step 3: Run `npx vitest run tests/domain`.** Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** `types.ts`, `dates.ts` and `money.ts`. Do date arithmetic on UTC-midnight `Date` objects built from the `YYYY-MM-DD` parts. `todayLocal` uses `getFullYear/getMonth/getDate`.
- [ ] **Step 5: Run `npx vitest run tests/domain`.** Expected: PASS. Also run `npx tsc --noEmit`, which must report no errors.
- [ ] **Step 6: Commit** (include the existing `docs/`): `git add -A && git commit -m "feat: scaffold project with date and money helpers"`

### Task 2: Reminder planning (pure)

**Files:**
- Create: `src/domain/plan.ts`
- Test: `tests/domain/plan.test.ts`

**Interfaces:**
- Consumes: Task 1 types and `advance`, `addDays`, `daysBetween`, `formatShort`, `formatMoney`.
- Produces:
  ```ts
  export type Action =
    | { kind: 'notify'; dueDate: string; title: string; body: string }
    | { kind: 'roll'; nextDate: string }
    | { kind: 'expire' };
  export function planActions(
    sub: Subscription, today: string,
    alreadySent: (dueDate: string) => boolean, currencySymbol: string,
  ): Action[];
  ```
  Notify actions always come before `roll`/`expire` in the returned array.

Rules (from the spec):
- `expired` → `[]`.
- **Not yet past** (`today <= nextDate`): if `daysBetween(today, nextDate) <= reminderDays` and `!alreadySent(nextDate)`, return one notify for `nextDate`. Use the normal wording even if the window was missed.
- **Past** (`today > nextDate`):
  - active with autoRenews: find the smallest k ≥ 1 with `advance(nextDate, cycle, k, anchorDay) >= today`. The newest missed date is `m = advance(..., k−1, ...)` (k−1 = 0 means `nextDate` itself). If `!alreadySent(m)`, add a late notify for `m`. Then add `roll` to the new date. If the new date is already inside its window and not sent, add a normal notify for it after the roll.
  - active without autoRenews, or cancelled: if `!alreadySent(nextDate)`, add a late notify, then `expire`.
- Title is always the subscription `name`. Body copy, where `N` is the day count (`0` → `"today"`, `1` → `"tomorrow"`, otherwise `"in N days"`) and `P = formatMoney(priceCents, symbol)`:
  | Case | Body |
  |---|---|
  | active, auto, upcoming | `renews {when} ({10 Dec}) — {P}` |
  | active, not auto, upcoming | `expires {when} ({10 Dec}) — {P}` |
  | cancelled, upcoming | `access ends on {10 Dec}` |
  | auto, late | `renewed on {10 Dec} (reminder missed while offline)` |
  | not auto, late | `expired on {10 Dec} (reminder missed while offline)` |
  | cancelled, late | `access ended on {10 Dec} (reminder missed while offline)` |

- [ ] **Step 1: Write failing tests.** Use a `sub()` factory with defaults (monthly, auto, active, reminderDays 3, price 1599, nextDate `2026-12-10`, anchorDay 10):
  - `due_in_window`: today `2026-12-07` → `[{notify, dueDate:'2026-12-10', body:'renews in 3 days (10 Dec) — $15.99'}]`
  - `before_window`: today `2026-12-06` → `[]`
  - `already_sent`: today `2026-12-08`, sent `{2026-12-10}` → `[]`
  - `due_today`: today `2026-12-10` → body `'renews today (10 Dec) — $15.99'`
  - `late_auto_single`: today `2026-12-11` → late notify for `2026-12-10`, then `roll` to `2027-01-10`
  - `late_auto_many_cycles`: weekly, nextDate `2026-11-01`, today `2026-11-25` → exactly one late notify, dueDate `2026-11-22`, then `roll` to `2026-11-29`. Nothing else: 29 Nov is 4 days away, outside the 3-day window. Assert length 2.
  - `rolled_into_window`: weekly, reminderDays 3, nextDate `2026-11-20`, today `2026-11-25` → late notify `2026-11-20`, roll `2026-11-27`, normal notify `2026-11-27` (`in 2 days`)
  - `not_auto_expires`: autoRenews false, today `2026-12-11` → late notify (`expired on 10 Dec …`), `expire`
  - `cancelled_upcoming`: status cancelled, today `2026-12-08` → body `'access ends on 10 Dec'`
  - `cancelled_past`: status cancelled, today `2026-12-11`, sent `{2026-12-10}` → `[{expire}]`
  - `expired_noop`: status expired → `[]`
- [ ] **Step 2: Run `npx vitest run tests/domain/plan.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `planActions`** in `src/domain/plan.ts`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: reminder planning rules"`

### Task 3: Storage and input validation

**Files:**
- Create: `src/db/open.ts`, `src/db/migrations.ts`, `src/db/repo.ts`, `src/domain/validate.ts`
- Test: `tests/db/repo.test.ts`, `tests/domain/validate.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces:
  ```ts
  // open.ts
  export function defaultDbPath(env: NodeJS.ProcessEnv): string;
  export function openDb(path: string): Database.Database; // mkdir -p, WAL, runs migrations; ':memory:' allowed
  // repo.ts
  export type SubscriptionInput = Omit<Subscription, 'id'|'createdAt'|'updatedAt'|'anchorDay'|'status'> & { status?: Status };
  export interface Repo {
    list(): Subscription[];                 // ordered by nextDate, then name
    get(id: number): Subscription | undefined;
    create(input: SubscriptionInput): Subscription;
    update(id: number, input: SubscriptionInput): Subscription;
    remove(id: number): void;               // also deletes its reminders_sent rows
    setStatus(id: number, status: Status): void;
    setNextDate(id: number, nextDate: string): void; // does NOT change anchorDay
    wasSent(subId: number, dueDate: string): boolean;
    recordSent(subId: number, dueDate: string, sentAt: string): boolean; // INSERT OR IGNORE; true if inserted
    getSettings(): Settings;
    saveSettings(s: Settings): void;
  }
  export function createRepo(db: Database.Database): Repo;
  // validate.ts
  export function parsePriceCents(raw: string): number | null;
  export type FormResult = { ok: true; value: SubscriptionInput } | { ok: false; errors: Record<string, string> };
  export function parseSubscriptionForm(form: Record<string, string>, defaults: Settings): FormResult;
  ```
- Schema (migration 1): `subscriptions` with the spec columns plus `anchor_day INTEGER NOT NULL`; `reminders_sent(subscription_id, due_date, sent_at, PRIMARY KEY(subscription_id, due_date))`; `settings(key TEXT PRIMARY KEY, value TEXT)`. `PRAGMA user_version` tracks the migration level.
- `create` and `update` set `anchorDay` to the day of month of `input.nextDate`. `update` does this only when `nextDate` changed. A changed `nextDate` re-arms the reminder on its own, because reminders are keyed by due date.

- [ ] **Step 1: Write failing tests.**
  - validate: `parsePriceCents('15.99') === 1599`, `('15,99') === 1599`, `('15') === 1500`, `(' 7.5 ') === 750`. These return `null`: `'0'`, `'-1'`, `'15.999'`, `'abc'`, `''`. `parseSubscriptionForm` with an empty name returns `errors.name`. A bad price returns `errors.price === 'Enter a price above 0, like 9.99'`. Cycle `'daily'` returns `errors.cycle`. Date `'2026-02-30'` returns `errors.nextDate`. A missing `reminderDays` falls back to `defaults.defaultReminderDays`. `reminderDays` `'400'` returns an error (allowed range 0–365). The `autoRenews` checkbox is absent → false and `'on'` → true.
  - repo (`openDb(':memory:')`): create → get round-trips every field, and `anchorDay` is 31 for nextDate `2026-01-31`. `list` is ordered by nextDate. `recordSent` twice returns `true` then `false`. `remove` deletes the reminder rows. `getSettings()` on a fresh DB returns `{currencySymbol:'$', defaultReminderDays:3}`. After `saveSettings`, a re-read returns the new values. Opening a file DB twice keeps its data and doesn't run the migrations again.
- [ ] **Step 2: Run `npx vitest run tests/db tests/domain/validate.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** `open.ts`, `migrations.ts`, `repo.ts` and `validate.ts`. Map snake_case columns to the camelCase fields inside `repo.ts` only.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: sqlite storage and form validation"`

### Task 4: Reminder runner, notifier, scheduler

**Files:**
- Create: `src/service/notifier.ts`, `src/service/runner.ts`, `src/service/scheduler.ts`
- Test: `tests/service/runner.test.ts`

**Interfaces:**
- Consumes: `planActions` (Task 2), `Repo` (Task 3), `todayLocal` (Task 1).
- Produces:
  ```ts
  // notifier.ts
  export type Notifier = (title: string, body: string) => Promise<void>; // rejects on failure
  export function notifySend(): Notifier; // spawns notify-send with the Global Constraints flags; rejects on spawn error or non-zero exit
  // runner.ts
  export interface CheckResult { sent: number; failed: number; skippedQuietHours: boolean }
  export function createChecker(deps: { repo: Repo; notify: Notifier; now: () => Date; log?: (msg: string) => void }): () => Promise<CheckResult>;
  // scheduler.ts
  export function startScheduler(check: () => Promise<unknown>, intervalMs?: number /* 3_600_000 */): { stop(): void }; // runs once immediately
  ```
- Checker behaviour:
  - If the local hour of `now()` is outside `[9, 21)`, return `{sent:0, failed:0, skippedQuietHours:true}` without touching anything.
  - For each subscription, build its actions with `planActions(sub, todayLocal(now()), d => repo.wasSent(sub.id, d), settings.currencySymbol)`, then run them in order:
    - **notify:** await `notify`. On success, `recordSent`. On failure, log the error, count it as failed, and **stop processing this subscription**, so no roll or expire happens.
    - **roll:** `setNextDate`. **expire:** `setStatus('expired')`.
  - Re-entrancy: if a check is still running, a second call returns the same in-flight promise.

- [ ] **Step 1: Write failing tests.** Use an in-memory repo, a fake notifier that records calls (and can be told to reject), and a fixed `now`:
  - `sends_once`: the sub is due in 3 days and now is 10:00. The first check sends 1. A second check sends 0, and the notifier was called once in total.
  - `quiet_hours`: now 22:30 → `skippedQuietHours: true` and the notifier is never called. Now 08:59 → skipped. Now 09:00 → sends.
  - `failure_retries`: the notifier rejects and the sub is late with autoRenews. The result is `failed: 1`, `wasSent` is false, and `nextDate` is unchanged. With a working notifier, the next check sends the late reminder and rolls.
  - `late_then_roll`: a late sub ends up with `nextDate` advanced and one `reminders_sent` row for the old date.
  - `overlap`: two calls to `check()` made without awaiting in between → notifier called once.
  - `edit_rearms`: send for `2026-12-10`, then `repo.update` the nextDate to `2026-12-12` with today `2026-12-09`. The next check sends again.
- [ ] **Step 2: Run `npx vitest run tests/service`.** Expected: FAIL.
- [ ] **Step 3: Implement** `notifier.ts` (`child_process.spawn`, no shell), `runner.ts` and `scheduler.ts` (`setInterval`).
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Manual check.** Run `npx tsx -e "import('./src/service/notifier.ts').then(m=>m.notifySend()('subtrack','test'))"`. A notification must appear and stay until dismissed.
- [ ] **Step 6: Commit:** `git add -A && git commit -m "feat: reminder runner with quiet hours and retry"`

### Task 5: Web dashboard and forms

**Files:**
- Create: `src/web/app.tsx`, `src/web/views.tsx`, `src/web/summary.ts`, `src/web/style.css.ts` (exports a CSS string)
- Test: `tests/web/summary.test.ts`, `tests/web/app.test.ts`

**Interfaces:**
- Consumes: `Repo`, `parseSubscriptionForm`, `monthlyCents`, `formatMoney`, `daysBetween`, `todayLocal`.
- Produces:
  ```ts
  // summary.ts
  export interface Summary { monthlyTotalCents: number; byCategory: { category: string; monthlyCents: number }[]; upcoming: Subscription[] }
  export function summarize(subs: Subscription[], today: string): Summary;
  // byCategory: active only, null category → 'Uncategorised', sorted by monthlyCents desc
  // upcoming: active or cancelled, today <= nextDate <= today+30, ordered by nextDate
  // app.tsx
  export function createApp(deps: { repo: Repo; now: () => Date }): Hono;
  ```
- Routes (HTML forms, POST-redirect-GET):
  | Route | Behaviour |
  |---|---|
  | `GET /` | Dashboard: monthly total, upcoming (30 days, with ⚠ when inside the reminder window), category breakdown, full table sorted by next date. Cancelled and expired rows are greyed and show their status. |
  | `GET /new`, `POST /new` | The add form. Invalid input re-renders with the field errors and the entered values (status 400). Valid input redirects to `/`. |
  | `GET /:id/edit`, `POST /:id/edit` | The same form, including a Status select, which is how reactivation works. An unknown id → 404. |
  | `POST /:id/cancel` | `setStatus('cancelled')` → redirect `/` |
  | `POST /:id/delete` | The edit page has a delete button guarded by `onclick="return confirm('Delete …?')"`. `repo.remove` → redirect `/`. |
  | `GET /settings`, `POST /settings` | Currency symbol (1–3 chars) and default reminder days (0–365). |
  Each page has a `<style>` from `style.css.ts`, uses system fonts and supports dark mode via `prefers-color-scheme`. Other styling is the builder's choice.

- [ ] **Step 1: Write failing tests.**
  - summary: active monthly 1599 + active yearly 12000 + cancelled monthly 999 → `monthlyTotalCents === 2599`. A null category shows as `'Uncategorised'`. A sub 31 days out is not in `upcoming`. A cancelled sub 5 days out is in `upcoming`.
  - app (via `app.request`, with an in-memory repo): `POST /new` with valid fields → 302 to `/`, and `GET /` contains the name and `$15.99`. `POST /new` with price `0` → 400 with the price error text. `POST /1/cancel` → the status is cancelled and the dashboard total excludes it. `POST /1/edit` with status `active` and a new date reactivates it. `GET /999/edit` → 404. `POST /settings` with symbol `€` → the dashboard shows `€`.
- [ ] **Step 2: Run `npx vitest run tests/web`.** Expected: FAIL.
- [ ] **Step 3: Implement** `summary.ts`, `views.tsx` (JSX components; Hono escapes output) and `app.tsx`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit:** `git add -A && git commit -m "feat: dashboard and subscription forms"`

### Task 6: Entry point, systemd service, README

**Files:**
- Create: `src/main.ts`, `src/install-service.ts`, `README.md`
- Test: `tests/install-service.test.ts`

**Interfaces:**
- Consumes: `openDb`, `defaultDbPath`, `createRepo`, `createChecker`, `notifySend`, `startScheduler`, `createApp`.
- Produces:
  ```ts
  export function unitFile(opts: { nodePath: string; mainPath: string; workDir: string }): string;
  ```
- `main.ts`: `node dist/main.js` starts the server and the scheduler and logs `subtrack listening on http://127.0.0.1:4317`. `node dist/main.js install-service` writes `~/.config/systemd/user/subtrack.service` and runs `systemctl --user daemon-reload` and `systemctl --user enable --now subtrack.service`. If the port is in use (`EADDRINUSE`), print `Port 4317 is in use — is subtrack already running? (systemctl --user status subtrack)` and exit with code 1. SIGTERM stops the scheduler, closes the server and closes the DB.
- The unit file has `[Unit] Description=Subscription tracker`; `[Service] ExecStart=<nodePath> <mainPath>`, `WorkingDirectory=<workDir>`, `Restart=on-failure`; and `[Install] WantedBy=default.target`. The notifier needs `DBUS_SESSION_BUS_ADDRESS`. A systemd user service inherits it from the user manager, and the README says how to check that.

- [ ] **Step 1: Write a failing test.** `unitFile({nodePath:'/usr/bin/node', mainPath:'/x/dist/main.js', workDir:'/x'})` contains `ExecStart=/usr/bin/node /x/dist/main.js`, `Restart=on-failure` and `WantedBy=default.target`.
- [ ] **Step 2: Run `npx vitest run tests/install-service.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** `install-service.ts` and `main.ts`. `nodePath = process.execPath`, and `mainPath` is resolved from `import.meta.url`.
- [ ] **Step 4: Run the full suite and the build:** `npm test && npm run build`. Expected: all tests pass and tsc reports no errors.
- [ ] **Step 5: Smoke test.** Run `SUBTRACK_DB=/tmp/st-smoke.db npm start`. Then `curl -s http://127.0.0.1:4317/ | grep -i monthly` must match. Starting a second instance must print the port-in-use message and exit 1.
- [ ] **Step 6: Write `README.md`** covering install (`npm ci && npm run build && node dist/main.js install-service`), opening `http://127.0.0.1:4317`, logs (`journalctl --user -u subtrack -f`), backup (copy `~/.local/share/subtrack/subtrack.db`), the quiet hours, and the DBus check (`systemctl --user show-environment | grep DBUS`).
- [ ] **Step 7: Commit:** `git add -A && git commit -m "feat: service entry point, systemd install, README"`

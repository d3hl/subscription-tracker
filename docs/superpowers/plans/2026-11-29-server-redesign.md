# Subscription Tracker v2 Implementation Plan

> **For agentic workers:** each task is one Linear child, implemented and tested by
> DeepSeek through Contract Master, verified and merged by Codex. Implement only the task
> you were given, test first. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Run the tracker on a server behind Cloudflare with a login and email reminders,
add trial and paused subscriptions, and redesign every page after the owner's mock-up.

**Architecture:** Same single Node process as v1. Domain rules stay pure in `src/domain`
(`plan.ts` gains trial and paused rules). Configuration from environment moves into
`src/config.ts`. Login lives in `src/auth`. Pages stay server-rendered Hono JSX with one
small browser script for instant filters and toggles.

**Tech Stack:** Node.js ≥ 22, TypeScript (ESM, strict), Hono + `hono/jsx`,
`better-sqlite3`, Vitest, `nodemailer` (new), Node `crypto` (scrypt).

**Spec:** `docs/superpowers/specs/2026-11-29-server-redesign-design.md` (v2, wins over v1)
and `docs/superpowers/specs/2026-11-28-subscription-tracker-design.md` (v1).

## Global Constraints

- Everything in v1's Global Constraints still holds except where listed here.
- Statuses are exactly `active | trial | paused | cancelled | expired`.
- Migrations are append-only entries in `MIGRATIONS` (`src/db/migrations.ts`); never edit
  migration 1.
- Default listen address `127.0.0.1`, port `4317`; overrides `SUBTRACK_HOST`, `SUBTRACK_PORT`.
- New runtime dependency allowed: `nodemailer` (plus dev `@types/nodemailer`). No other new
  dependency. Everything must install with `npm ci --ignore-scripts`.
- No web fonts, CDNs or external images. System font stack only.
- Secrets (password, SMTP password, session tokens) never appear in logs, error pages or
  the repository. Session tokens are stored only as SHA-256 hashes.
- Pages work without JavaScript; the browser script only enhances.
- Phone layout is out of scope; desktop and tablet widths only.
- All existing v1 tests keep passing, except web tests a task explicitly updates.

## Review Focus

1. **Resume missed while offline across renewals:** a paused monthly plan, frozen
   `nextDate` 2026-10-05, `resumeDate` 2026-11-10, checked on 2026-12-20 sends exactly one
   late "resumed on 10 Nov" email and activates with `nextDate` `2026-12-05` (the first
   renewal on or after 10 Nov); no burst of emails (Task 1 test).
2. **Manual resume with a frozen past date:** resuming a paused plan whose `nextDate` is in
   the past never produces a "renewed … missed" email (Task 1 test).
3. **Upgrade of a real v1 database:** migration keeps every row, status and
   `reminders_sent` row (Task 1 test).
4. **Cross-site form post:** a POST with a valid session cookie but `Origin:
   https://evil.example`, or with neither `Origin` nor `Referer`, is rejected with 403 and
   changes nothing (Task 3 test).
5. **SMTP failure:** a rejected send records nothing, rolls nothing, and the log line does
   not contain the SMTP password (Task 2 test).

---

### Task 1: Trial, paused and resume date

**Files:**
- Modify: `src/domain/types.ts`, `src/domain/plan.ts`, `src/domain/validate.ts`,
  `src/db/migrations.ts`, `src/db/repo.ts`, `src/service/runner.ts`, `src/web/app.tsx`,
  `src/web/views.tsx`, `src/web/summary.ts`
- Test: `tests/domain/plan.test.ts`, `tests/domain/validate.test.ts`, `tests/db/repo.test.ts`,
  `tests/service/runner.test.ts`, `tests/web/app.test.ts`, `tests/web/summary.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type Status = 'active' | 'trial' | 'paused' | 'cancelled' | 'expired';
  export const STATUSES: readonly Status[];            // in that order
  export const CYCLE_SUFFIX: Record<Cycle, string>;    // wk, mo, qtr, yr (moved from views.tsx)
  // Subscription gains:
  resumeDate: string | null;
  ```
- Produces (`plan.ts`):
  ```ts
  export type Action =
    | { kind: 'notify'; dueDate: string; title: string; body: string }
    | { kind: 'roll'; nextDate: string }
    | { kind: 'expire' }
    | { kind: 'activate'; nextDate: string };   // status → active, nextDate set, resumeDate cleared
  export function resumedNextDate(sub: Subscription, from: string): string | null;
  ```
  `resumedNextDate`: auto-renewing → the first `advance(sub.nextDate, cycle, k, anchorDay)`
  with k ≥ 0 that is ≥ `from`; not auto-renewing → `sub.nextDate` if ≥ `from`, else `null`
  (meaning expire).
- Produces (`repo.ts`): `SubscriptionInput` gains optional `resumeDate?: string | null`;
  new methods `activate(id: number, nextDate: string): void` and
  `pause(id: number, resumeDate: string | null): void`.
- Produces (`validate.ts`): `parseSubscriptionForm(form, defaults, today: string)`; form
  field `resumeDate`.
- Produces (`app.tsx`): routes `POST /:id/pause`, `POST /:id/resume`.

**Reminder copy** (exact; `d` = `formatShort`, `p` = `formatMoney(priceCents)`,
`s` = `CYCLE_SUFFIX[cycle]`, `rel` = v1's `relativeDay`):

| Case | Upcoming | Late |
|---|---|---|
| trial, auto-renews | `trial ends ${rel} (${d}), then ${p}/${s}` | `trial ended on ${d} (reminder missed while offline)` |
| trial, no auto-renew | `trial ends ${rel} (${d}), no charge after` | same late text as above |
| paused, resume date | `resumes ${rel} (${d}) — ${p}` | `resumed on ${d} (reminder missed while offline)` |
| paused, resume = renewal date | `resumes and renews ${rel} (${d}) — ${p}` | same late text as above |

**Rules** (in `planActions`, today = `t`):
- `trial`, `t ≤ nextDate`: v1 upcoming rule with the trial copy.
- `trial`, `t > nextDate`, auto-renews: the v1 active auto-renew rule, unchanged in shape
  (one late reminder for the most recent missed date, never one per cycle), except that
  `activate` replaces `roll`. With k the smallest k ≥ 1 where
  `advance(nextDate, cycle, k, anchorDay) ≥ t`: the most recent missed date is `nextDate`
  when k = 1 (late **trial** copy) and `advance(…, k − 1, …)` when k > 1 (late v1 active
  copy, "renewed on …"); notify it if not sent; then `activate` with
  `advance(…, k, …)`; then an upcoming renewal notify for that date if inside the window
  (v1 active copy).
- `trial`, `t > nextDate`, no auto-renew: late trial notify (if not sent), then `expire`.
- `paused`, no `resumeDate`: `[]`.
- `paused`, `t < resumeDate`: upcoming resume notify keyed by `resumeDate` when inside
  `reminderDays` and not sent; combined copy when `resumedNextDate(sub, resumeDate) === resumeDate`.
- `paused`, `t ≥ resumeDate`: notify keyed by `resumeDate` if not sent (upcoming copy with
  `rel = 'today'` when `t === resumeDate`, else late copy); then `n = resumedNextDate(sub,
  resumeDate)`: `null` → `expire`, else `activate(n)`. No other notify in the same check.
- `active`, `cancelled`, `expired`: unchanged from v1.

- [ ] **Step 1: Write failing plan tests** in `tests/domain/plan.test.ts` (keep all 11 v1
  cases). Use monthly `S$` plans, `reminderDays: 3`:
  ```ts
  // trial_upcoming: trial, autoRenews, nextDate 2026-12-08, today 2026-12-05
  //   → [notify 2026-12-08 'trial ends in 3 days (8 Dec), then S$12.98/mo']
  // trial_upcoming_no_renew: same, autoRenews false → body 'trial ends in 3 days (8 Dec), no charge after'
  // trial_converts: trial, autoRenews, nextDate 2026-12-08, today 2026-12-09
  //   → [notify late 'trial ended on 8 Dec (reminder missed while offline)', activate 2027-01-08]
  // trial_converts_after_missed_cycles: trial, autoRenews, monthly, nextDate 2026-12-08, today 2027-02-09
  //   → [notify 2027-02-08 late 'renewed on 8 Feb (reminder missed while offline)', activate 2027-03-08]
  //   (exactly these two actions; same shape as v1 active with roll → activate)
  // trial_expires: same with autoRenews false → [late notify, expire]
  // paused_no_resume: paused, resumeDate null, nextDate 2026-01-01, today 2026-12-01 → []
  // paused_resume_reminder: paused, nextDate 2026-10-05, resumeDate 2027-01-12, today 2027-01-09
  //   → [notify 2027-01-12 'resumes in 3 days (12 Jan) — S$35.97']
  // paused_resume_same_day_as_renewal: nextDate 2026-12-12 monthly, resumeDate 2027-01-12, today 2027-01-09
  //   → body 'resumes and renews in 3 days (12 Jan) — S$35.97'
  // paused_resumes_today: resumeDate 2027-01-12, today 2027-01-12, nextDate 2026-10-05
  //   → [notify 'resumes today (12 Jan) — S$35.97', activate 2027-02-05]
  // paused_resume_missed (Review Focus 1): monthly, nextDate 2026-10-05, resumeDate 2026-11-10, today 2026-12-20
  //   → [notify 2026-11-10 'resumed on 10 Nov (reminder missed while offline)', activate 2026-12-05]
  // paused_resume_no_renew_passed: autoRenews false, nextDate 2026-10-05, resumeDate 2026-11-10, today 2026-11-10
  //   → [notify ..., expire]
  // resumedNextDate: monthly nextDate 2026-10-05 from 2026-10-05 → 2026-10-05; from 2026-10-06 → 2026-11-05
  ```
- [ ] **Step 2: Run `npx vitest run tests/domain/plan.test.ts`.** Expected: new cases FAIL.
- [ ] **Step 3: Implement** the types, `resumedNextDate` and the rules above in `plan.ts`.
- [ ] **Step 4: Run it again.** Expected: PASS, including the 11 v1 cases.
- [ ] **Step 5: Write failing storage tests** in `tests/db/repo.test.ts`:
  `migration_upgrades_v1` (Review Focus 3): build a DB with only migration 1 applied
  (`db.exec(MIGRATIONS[0]); db.pragma('user_version = 1')`), insert one active, one
  cancelled and one expired row plus a `reminders_sent` row, run `migrate`; all rows,
  statuses and the sent row are unchanged and `resumeDate` is `null`.
  `pause_and_activate`: `pause(id, '2027-01-12')` gives status `paused` and that
  `resumeDate`; `activate(id, '2027-02-05')` gives `active`, that `nextDate`, `resumeDate`
  `null`. `status_check`: inserting status `'bogus'` throws.
- [ ] **Step 6: Implement** migration 2 (rebuild `subscriptions` with the wider `CHECK`
  and nullable `resume_date TEXT`, copy rows, keep ids, inside the existing transaction) and
  the repo changes. Run `npx vitest run tests/db`. Expected: PASS.
- [ ] **Step 7: Write failing runner tests** in `tests/service/runner.test.ts`: an
  `activate` action calls `repo.activate`; `manual_resume_no_false_late` (Review Focus 2):
  paused monthly with `nextDate` 2026-10-05 resumed via `POST /1/resume` on 2026-12-01 (now
  10:00), then one check sends nothing and leaves `nextDate` 2026-12-05.
- [ ] **Step 8: Implement** runner handling of `activate`, and in `app.tsx`:
  `POST /:id/pause` (only from active or trial, else 409; sets `resumeDate` null) and
  `POST /:id/resume` (paused only, else 409; `resumedNextDate(sub, today)` → `activate` or
  `setStatus('expired')`). Both redirect to `/`. In `POST /:id/edit`, when the stored status
  is paused, the submitted status is active and the submitted `nextDate` equals the stored
  one, apply the same resume rule instead of saving the frozen date.
- [ ] **Step 9: Write failing validation and summary tests:** `resumeDate` before today →
  error `'Pick today or a later date'`; `resumeDate` with a status other than paused is
  ignored (saved as `null`); status `trial` and `paused` accepted. `summarize` counts trial
  in `monthlyTotalCents`; paused is not counted.
- [ ] **Step 10: Implement** them, and in `views.tsx` add Trial and Paused to the status
  select (also on the add form, default Active) and a "Resume on" date input
  (`name="resumeDate"`, always rendered). Run `npm test && npx tsc --noEmit`. Expected: all
  pass.
- [ ] **Step 11: Commit:** `git commit -am "feat: trial and paused subscriptions with resume date"`

---

### Task 2: Email reminders and server settings

**Files:**
- Create: `src/config.ts`
- Modify: `src/service/notifier.ts`, `src/main.ts`, `src/install-service.ts`, `README.md`,
  `package.json`, `package-lock.json`
- Test: `tests/config.test.ts`, `tests/service/notifier.test.ts`, `tests/install-service.test.ts`

**Interfaces:**
- Consumes: `Notifier = (title: string, body: string) => Promise<void>` (v1).
- Produces (`config.ts`):
  ```ts
  export interface SmtpConfig { host: string; port: number; secure: boolean;
    user: string | null; pass: string | null; from: string; to: string }
  export interface Config { host: string; port: number; notifier: 'notify-send' | 'email';
    smtp: SmtpConfig | null; publicUrl: string | null }
  export class ConfigError extends Error {}
  export function loadConfig(env: NodeJS.ProcessEnv): Config;
  ```
  Variables: `SUBTRACK_HOST` (default `127.0.0.1`), `SUBTRACK_PORT` (default 4317),
  `SUBTRACK_NOTIFIER` (`notify-send` default, or `email`), `SUBTRACK_SMTP_HOST`,
  `SUBTRACK_SMTP_PORT` (default 587), `SUBTRACK_SMTP_SECURE` (`true`/`false`, default
  `false`), `SUBTRACK_SMTP_USER`, `SUBTRACK_SMTP_PASS` (both or neither),
  `SUBTRACK_MAIL_FROM`, `SUBTRACK_MAIL_TO`, `SUBTRACK_PUBLIC_URL` (optional here; Task 3
  makes it required). With `email`, host, from and to are required. A `ConfigError` message
  names the variable and never includes a value.
- Produces (`notifier.ts`):
  ```ts
  export function subjectFor(title: string, body: string): string;
  export function emailNotifier(smtp: SmtpConfig, publicUrl: string | null,
    transport?: Pick<import('nodemailer').Transporter, 'sendMail'>): Notifier;
  ```
  `subjectFor('Netflix', 'renews in 3 days (10 Dec) — $15.99')` → `'Netflix renews in 3 days'`
  (title, a space, body up to the first `' ('`). The plain-text body is the full reminder
  line `${title} ${body}`, then, when `publicUrl` is set, a blank line and `Open the
  dashboard: ${publicUrl}`.

- [ ] **Step 1: Add `nodemailer` and `@types/nodemailer`** with
  `npm install --ignore-scripts nodemailer && npm install --ignore-scripts -D @types/nodemailer`.
- [ ] **Step 2: Write failing tests.** `config.test.ts`: defaults; `email` without
  `SUBTRACK_MAIL_TO` throws `ConfigError` whose message contains `SUBTRACK_MAIL_TO`;
  `SUBTRACK_SMTP_USER` without `SUBTRACK_SMTP_PASS` throws; a bad port throws; an error for
  `SUBTRACK_SMTP_PASS=hunter2-secret` never contains `hunter2-secret`.
  `notifier.test.ts`: `subjectFor` cases above; with nodemailer
  `createTransport({ jsonTransport: true })`, a send produces `from`, `to`, subject and text
  as specified; a transport whose `sendMail` rejects makes the notifier reject, and (Review
  Focus 5, via `createChecker` with a logging spy and the SMTP password `hunter2-secret` in
  config) nothing is recorded or rolled and no log line contains `hunter2-secret`.
  `install-service.test.ts`: the unit contains `EnvironmentFile=-%h/.config/subtrack/env`.
- [ ] **Step 3: Run `npx vitest run tests/config.test.ts tests/service tests/install-service.test.ts`.**
  Expected: new tests FAIL.
- [ ] **Step 4: Implement** `config.ts`, `emailNotifier`, the `EnvironmentFile=` line, and
  in `installService` create `~/.config/subtrack/env` with mode `0600` only if missing,
  holding every variable above commented out plus `# TZ=Asia/Singapore`; then print
  `Run "loginctl enable-linger $USER" so subtrack keeps running when you are logged out.`
  `main.ts` uses `loadConfig` (on `ConfigError`: print the message, exit 1), listens on
  `config.host`, picks the notifier from `config.notifier`, and logs
  `subtrack listening on http://${host}:${port}`.
- [ ] **Step 5: Run `npm test && npx tsc --noEmit`.** Expected: all pass.
- [ ] **Step 6: Update `README.md`:** a "Run on a server" section (install, edit
  `~/.config/subtrack/env`, set `TZ`, enable linger, restart), "Email reminders" (variables,
  that reminders are recorded only after the mail server accepts them, quiet hours use the
  server's `TZ`). The server section says plainly: the app has no login yet, so keep it on
  `127.0.0.1` and do not expose it through a tunnel or any other route. No Cloudflare
  instructions in this task.
- [ ] **Step 7: Commit:** `git add -A && git commit -m "feat: email reminders and server configuration"`

---

### Task 3: Login and sessions

**Files:**
- Create: `src/auth/password.ts`, `src/auth/sessions.ts`, `src/auth/guard.ts`,
  `src/auth/throttle.ts`, `src/cli/set-password.ts`
- Modify: `src/db/migrations.ts`, `src/config.ts`, `src/web/app.tsx`, `src/web/views.tsx`,
  `src/main.ts`, `README.md`
- Test: `tests/auth/password.test.ts`, `tests/auth/sessions.test.ts`,
  `tests/auth/throttle.test.ts`, `tests/web/auth.test.ts`, `tests/web/app.test.ts`, `tests/config.test.ts`

**Interfaces:**
- Consumes: `Config` (Task 2), `Repo.getSettings` (v1).
- Produces:
  ```ts
  // password.ts — scrypt (N=16384, r=8, p=1, keylen 64), 16-byte random salt,
  // stored as 'scrypt$<salt hex>$<hash hex>'; compare with timingSafeEqual
  export function hashPassword(password: string): string;
  export function verifyPassword(password: string, stored: string): boolean;
  export const MIN_PASSWORD_LENGTH = 12;
  // sessions.ts — table from migration 3
  export interface SessionStore {
    getPasswordHash(): string | null;
    setPassword(password: string, now: Date): void;  // stores hash, deletes all sessions
    create(now: Date): string;                       // returns raw token (32 random bytes, base64url)
    check(token: string, now: Date): boolean;        // valid → slides expiry to now + 30 days
    destroy(token: string): void;
  }
  export function createSessionStore(db: Database.Database): SessionStore;
  // throttle.ts — 5 failures per key per 15 minutes, then each attempt waits 3000 ms
  export function createThrottle(opts?: { sleep?: (ms: number) => Promise<void> }): {
    before(key: string, now: Date): Promise<void>;
    fail(key: string, now: Date): void;
    succeed(key: string): void;
  };
  ```
  `createApp` deps become `{ repo, now, sessions: SessionStore, publicUrl: string,
  throttle?: ReturnType<typeof createThrottle> }`.
- Migration 3: `CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, created_at TEXT NOT
  NULL, expires_at TEXT NOT NULL)`. The password hash is the `settings` row
  `password_hash`, which `getSettings` never returns.
- Cookie: name `subtrack_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 30 days,
  `Secure` when `publicUrl` starts with `https:`.

- [ ] **Step 1: Write failing unit tests.** `password`: a hash verifies the right password
  and rejects a wrong one; two hashes of one password differ. `sessions`: a created token
  checks true; after `destroy` false; at created + 31 days false; a check at day 20 slides
  so day 45 is still valid; `setPassword` invalidates every session; only SHA-256 hashes are
  stored (the raw token is not in the table). `throttle`: the 6th failed attempt within 15
  minutes waits 3000 ms (spy `sleep`); attempts after 15 minutes do not wait; `succeed`
  resets. `config`: `SUBTRACK_PUBLIC_URL` is now required and must be an `http(s)` origin.
- [ ] **Step 2: Run `npx vitest run tests/auth tests/config.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** `password.ts`, `sessions.ts`, `throttle.ts`, migration 3 and
  the config change. Run the same tests. Expected: PASS.
- [ ] **Step 4: Write failing web tests** in `tests/web/auth.test.ts`: without a password
  set, `GET /` returns 503 with the text `Run "subtrack set-password"`; with one set,
  `GET /` without a cookie redirects 302 to `/login` and `POST /new` returns 401;
  `POST /login` with the right password (and `Origin` = `publicUrl`) redirects to `/` with
  the cookie flags above; a wrong password re-renders `/login` with `Wrong password` and no
  cookie; `POST /logout` clears the cookie and the token no longer works; Review Focus 4
  (cross-site `Origin`, and no `Origin`/`Referer`) → 403 and no change. Throttle key is
  the `CF-Connecting-IP` header, else the socket address.
- [ ] **Step 5: Implement** `guard.ts` (Hono middleware: password-not-set check, session
  check, `Origin`/`Referer` check against `new URL(publicUrl).origin` for every non-GET),
  `GET/POST /login`, `POST /logout`, a plain login page in `views.tsx` (single password
  field, `autocomplete="current-password"`), and a Logout button in the header. Only
  `/login` and `/app.js` (Task 4) skip the session check.
- [ ] **Step 6: Update `tests/web/app.test.ts`:** create the app with a session store
  and `publicUrl: 'http://127.0.0.1:4317'`, set a password, log in in `beforeEach`, and
  send the cookie and `Origin` with every request. All v1 web tests pass unchanged in
  substance.
- [ ] **Step 7: Implement** `src/cli/set-password.ts` (`subtrack set-password`: reads the
  password twice from the TTY without echo, rejects mismatches and anything shorter than
  `MIN_PASSWORD_LENGTH`, calls `setPassword`, prints `Password set. All sessions signed
  out.`) and wire it in `main.ts`. `README.md`: set the password before first start, and
  add "Behind Cloudflare" (run `cloudflared` on the same server with the service
  `http://127.0.0.1:4317`; keep `SUBTRACK_HOST` at `127.0.0.1`; set `SUBTRACK_PUBLIC_URL`
  to the Cloudflare hostname; recommended: put Cloudflare Access in front). Exposure is
  documented only here, after login exists.
- [ ] **Step 8: Run `npm test && npx tsc --noEmit`.** Expected: all pass.
- [ ] **Step 9: Commit:** `git add -A && git commit -m "feat: single-user login with sessions"`

---

### Task 4: Dashboard redesign

**Files:**
- Create: `src/web/dashboard.tsx`, `src/web/client.ts` (exports the browser script as a string)
- Modify: `src/web/style.css.ts`, `src/web/summary.ts`, `src/web/views.tsx`,
  `src/web/app.tsx`, `src/domain/money.ts`
- Test: `tests/web/summary.test.ts`, `tests/web/dashboard.test.ts`, `tests/web/app.test.ts`,
  `tests/domain/money.test.ts`

**Interfaces:**
- Consumes: `Status`, `CYCLE_SUFFIX`, `resumedNextDate` (Task 1); login guard (Task 3).
- Produces (`money.ts`): `yearlyCents(priceCents: number, cycle: Cycle): number`
  (weekly ×52, monthly ×12, quarterly ×4, yearly ×1; exact integers).
- Produces (`summary.ts`):
  ```ts
  export type UpcomingKind = 'renews' | 'trial-ends' | 'access-ends' | 'resumes';
  export interface Summary {
    monthlyTotalCents: number; yearlyTotalCents: number;   // active + trial
    activeCount: number; trialCount: number;               // activeCount includes trials
    due7: { totalCents: number; count: number };           // billing dates only, today..today+7
    stopped: { monthlyCents: number; yearlyCents: number; pausedCount: number; cancelledCount: number };
    byCategory: { category: string; colour: 0 | 1 | 2 | 3 | 4; monthlyCents: number;
                  yearlyCents: number; percent: number }[];  // top 4 by monthly spend, then 'Other' (colour 4)
    upcoming: { sub: Subscription; date: string; kind: UpcomingKind; bills: boolean }[];  // today..today+30
  }
  export function categoryColour(summary: Summary, category: string | null): 0 | 1 | 2 | 3 | 4;
  ```
  `bills` is true for active renewals, auto-renewing trial ends and resumes where
  `resumedNextDate(sub, resumeDate) === resumeDate`. Percentages are rounded integers.
- Browser script `GET /app.js` (`text/javascript`, no session needed). Row elements carry
  `data-name`, `data-status`, `data-category`, `data-next`, `data-price`, `data-monthly`;
  every spend figure carries `data-monthly` and `data-yearly` text. `localStorage` keys
  `subtrack.theme` (`light`/`dark`; sets `data-theme` on `<html>`) and `subtrack.period`
  (`monthly`/`yearly`).

Layout, copy and badges are exactly as in the v2 spec, section 4 ("Look and dashboard").

- [ ] **Step 1: Write failing tests.** `money`: `yearlyCents(9999,'yearly') === 9999`,
  `yearlyCents(1000,'weekly') === 52000`. `summary` (today 2026-11-29, `S$`): a fixture
  matching the mock-up's nine rows (reminder window 7 days; Microsoft 365 S$139.00/yr,
  Disney+ S$139.98/yr, Google One S$35.97/qtr paused, YouTube S$15.98 cancelled) gives
  `monthlyTotalCents` 8715, `activeCount` 7,
  `trialCount` 1, `due7` `{ totalCents: 3594, count: 3 }`, stopped 1 paused + 1 cancelled;
  a non-renewing trial ending in 3 days is in `upcoming` with `bills: false` and not in
  `due7`; six categories → five entries, the last `Other` with colour 4.
  `dashboard.test.ts`: the four card labels `MONTHLY SPEND`, `ACTIVE`, `DUE IN 7 DAYS`,
  `STOPPED` (text, CSS may uppercase), `Includes 1 trial`; a row within its reminder window
  has the badge text `Renews in 2 days`; a cancelled row comes after every active row and its
  price is inside `<s>`; a yearly row shows `S$11.58 / mo`; `data-name` of
  `<b>"x"</b>` is escaped; `/app.js` returns 200 `text/javascript` without a cookie; the
  `⋯` menu is a `<details>` holding Edit, Pause or Resume, Cancel and Delete (Delete links to
  the existing confirmation on the edit page).
- [ ] **Step 2: Run `npx vitest run tests/web tests/domain/money.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** `yearlyCents`, the new `summarize`, the dashboard components in
  `dashboard.tsx` and the tokens in `style.css.ts`: custom properties for background,
  surface, border, text, muted, accent, warning, danger, success and five category colours,
  plus radius, a spacing scale and a type scale, for light (default), dark
  (`prefers-color-scheme` unless `data-theme` is set) and `[data-theme=dark|light]`;
  `font-variant-numeric: tabular-nums` on money.
- [ ] **Step 4: Implement** `client.ts`: search (name and category, case-insensitive),
  status select, category chips, sort select (Next renewal, Name, Price high→low, Monthly
  cost; stopped rows always stay below), the Monthly/Yearly switch and the theme button. The
  controls render with `hidden` and the script removes it, so without JS the page shows the
  server-sorted list only.
- [ ] **Step 5: Update `tests/web/app.test.ts`** markup assertions that relied on the old
  `<table>` (`warning_marker`, `inactive_rows`) to the new row markup, same behaviour.
- [ ] **Step 6: Run `npm test && npx tsc --noEmit`.** Expected: all pass.
- [ ] **Step 7: Commit:** `git add -A && git commit -m "feat: redesigned dashboard"`

---

### Task 5: Forms, settings and login in the new style

**Files:**
- Modify: `src/web/views.tsx`, `src/web/style.css.ts`, `README.md`
- Test: `tests/web/app.test.ts`, `tests/web/auth.test.ts`

**Interfaces:**
- Consumes: the tokens (Task 4), the login page (Task 3), the form fields (Task 1).

- [ ] **Step 1: Write failing tests:** the add, edit, settings and login pages each render
  inside an element with class `card` and include the token stylesheet (`--color-accent`)
  with both theme blocks; a field error renders next to its field with
  `aria-describedby` pointing at it; the "Resume on" field has a hint `Only for paused
  subscriptions`; the edit page's Delete keeps its `confirm(` prompt.
- [ ] **Step 2: Run `npx vitest run tests/web`.** Expected: FAIL.
- [ ] **Step 3: Implement:** a centred card per page, labelled fields in one column, inline
  errors in the danger colour with an icon and text, primary (accent) and secondary
  buttons, the header shared with the dashboard. The script from Task 4 shows "Resume on"
  only when Paused is selected; without JS it always shows.
- [ ] **Step 4: Run `npm test && npx tsc --noEmit`.** Expected: all pass.
- [ ] **Step 5: README:** replace v1's desktop-only wording with the v2 summary (server,
  login, email, Cloudflare) and the owner's manual checks: a real email arrives from the
  server, login works through the Cloudflare hostname, both themes match the mock-up.
- [ ] **Step 6: Commit:** `git add -A && git commit -m "feat: restyled forms, settings and login"`

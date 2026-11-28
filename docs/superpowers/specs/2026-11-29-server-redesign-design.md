# Subscription tracker v2: server deployment, new statuses and redesign

Status: draft, 2026-11-29. Builds on
[2026-11-28-subscription-tracker-design.md](2026-11-28-subscription-tracker-design.md)
(v1, merged). Where this document and v1 disagree, this one wins.

## Intent

The owner wants to use the tracker from other devices, not only the desktop it runs on,
and wants it to look and feel like a modern app. v1 is a loopback-only desktop service
with plain pages and desktop pop-up reminders. v2 moves it to a server behind Cloudflare,
adds a login, sends reminders by email, adds **trial** and **paused** subscriptions, and
redesigns every page after the owner's reference mock-up.

## Goals

- Runs on a separate Linux server, reached through Cloudflare from any browser.
- A login page protects every page and action.
- Reminders arrive by email.
- Subscriptions can be on **trial** or **paused** (with an optional resume date).
- The dashboard matches the reference mock-up (described below): calm, card-based,
  light and dark themes, with search, filters, sort, a Monthly/Yearly switch and a
  theme switch working instantly in the browser.

## Non-goals

- Phone layout. Desktop and tablet widths only (owner dropped it, 2026-11-29); the page
  must not break below that, but no dedicated narrow-screen design.
- More than one user, sign-up, or password reset by email.
- A single-page app, a client framework or a front-end build step.
- Configuring Cloudflare itself (tunnel, Access) from the app.

## Anti-goals

- The app listening on a public interface, or a page or action reachable without login.
- Passwords, SMTP credentials or session secrets in the repository, the database
  export or logs.
- A reminder recorded as sent when the email was not accepted.
- A reminder rule change that breaks any existing v1 reminder test.
- Pages that stop working without JavaScript (JS only enhances).

## Constraints

- Stack stays: TypeScript, Hono JSX rendered on the server, `better-sqlite3`, Vitest,
  Node ≥ 22, no front-end build. CSS stays in `src/web/style.css.ts`; browser JS is a
  small inline or served static script.
- Registered checks run `npm ci --ignore-scripts`: any new dependency must work without
  install scripts. Allowed new runtime dependency: `nodemailer` (and its types).
- No external fonts, CDNs or images: system font stack only.
- Data migrations are versioned (`src/db/migrations.ts`, append-only) and run at startup.
- Money stays integer cents; dates stay local calendar dates (`YYYY-MM-DD`).

## Approaches

| Approach | Trade-off |
|---|---|
| **A. Data and rules first, then email, login, then the new look (chosen)** | The redesign is built once, against the final statuses; each step keeps the tested reminder logic safe; the app can run on the server before the redesign lands. The new look arrives last. |
| B. New look first, then features | Fastest visible change, but the dashboard is built for three statuses and reworked for trial/paused, and the server move waits until the end. |
| C. Cloudflare Access instead of an in-app login | Least code, but the owner asked for a login page. Kept only as an optional extra layer. |

Interactivity level chosen by the owner's mock-up: server-rendered pages plus a small
progressive-enhancement script (not inline editing, not a SPA).

## Design

### 1. Statuses: trial and paused

`status` becomes `active | trial | paused | cancelled | expired`. New nullable column
`resume_date` (used only when paused). One new migration rebuilds the `subscriptions`
table with the wider `CHECK` and the new column (SQLite cannot alter a CHECK in place);
existing rows keep their values.

**Trial**
- `next_date` is the trial end date.
- Reminder within `reminder_days`: "Duolingo Super trial ends in 3 days (8 Dec), then
  S$12.98/mo" (price per cycle with the cycle suffix). Late wording: "trial ended on
  8 Dec (reminder missed while offline)".
- When `today > next_date`: if `auto_renews`, status becomes `active` and `next_date`
  rolls forward by whole cycles exactly like an active auto-renewing plan (same
  several-missed-cycles and already-due rules). Otherwise status becomes `expired`.
- Counts in monthly spend and in the active count ("Includes N trial").
- A trial that does not auto-renew reads "trial ends in 3 days (8 Dec), no charge
  after" and is not counted as a coming charge in "Due in 7 days". *[Claude's call]*
- **Upcoming list and "Due in 7 days":** the upcoming list shows renewals, trial ends,
  cancelled access ends and resume dates; "Due in 7 days" sums only dates that bill
  (active renewals, auto-renewing trial ends, resumes that renew). *[Claude's call]*

**Paused**
- No renewal reminders and no rolling forward; `next_date` is frozen.
- Excluded from monthly spend; counted in the "Stopped" card at its monthly equivalent.
- Optional `resume_date`. Reminder within `reminder_days` of it: "Google One resumes in
  3 days (12 Jan) — S$35.97". When `today >= resume_date`: status becomes `active`,
  `resume_date` is cleared and `next_date` becomes the first renewal date on or after
  `resume_date`, stepping by whole cycles from the frozen `next_date` (keeping
  `anchor_day`). Reminders for the resume and for that renewal use the normal
  `reminders_sent` de-duplication, keyed by the date they are for.
- Without `resume_date` it stays paused until edited.
- Only active or trial subscriptions can be paused; Pause from the ⋯ menu sets no resume
  date (add one by editing). *[Claude's call]*
- A resume that falls on the same day as the renewal sends one email, "Google One
  resumes and renews today (12 Jan) — S$35.97", keyed by that date; no extra
  `reminders_sent` column. *[Claude's call]*
- A resume date passed while the server was offline gets a late email, "resumed on
  12 Jan (reminder missed while offline)", then resumes as above. *[Claude's call]*
- **Manual resume** (⋯ menu, or setting Active in the edit form without a new next date)
  applies the same rule with today in place of `resume_date`, so no false "renewed …
  missed" email is sent for the frozen date. *[Claude's call]*
- **Not auto-renewing:** on resume, if the frozen `next_date` is still ahead it is kept;
  if it has passed, the subscription becomes `expired`. *[Claude's call]*

**Forms:** the status select gains Trial and Paused; a "Resume on" date field shows
when Paused is selected (progressive enhancement; always present without JS). Validation:
`resume_date` only with paused, and not before today when set. The ⋯ menu offers
Pause/Resume where sensible.

### 2. Email reminders

- New notifier using `nodemailer` over SMTP, selected by `SUBTRACK_NOTIFIER=email`
  (default stays `notify-send` for local use).
- Settings from environment only: `SUBTRACK_SMTP_HOST`, `SUBTRACK_SMTP_PORT`,
  `SUBTRACK_SMTP_SECURE`, `SUBTRACK_SMTP_USER`, `SUBTRACK_SMTP_PASS`,
  `SUBTRACK_MAIL_FROM`, `SUBTRACK_MAIL_TO`. Missing required values stop startup with a
  clear message naming the variable (never its value).
- Subject is the reminder title plus summary ("Netflix renews in 3 days"); plain-text
  body with the reminder line and a link to the dashboard (`SUBTRACK_PUBLIC_URL`,
  optional).
- Delivery rule unchanged: recorded as sent only after the SMTP server accepts it; on
  failure log and retry next hourly check. Quiet hours (09:00–21:00) unchanged.
- Dates and quiet hours use the server's local time; the README tells the owner to set
  `TZ` in the service environment.

### 3. Server deployment and login

- Listen address stays `127.0.0.1` by default; `SUBTRACK_HOST` may override it, but the
  README documents running `cloudflared` on the same server pointing at loopback.
  Cloudflare provides HTTPS.
- `install-service` writes the unit with an `EnvironmentFile=` pointing at
  `~/.config/subtrack/env` (created mode 0600 if missing, with commented keys) and tells
  the owner to run `loginctl enable-linger` so the user service runs without a login.
- **Login:** single user. `subtrack set-password` (CLI, prompts twice, no echo) stores a
  scrypt hash with salt in `settings` (Node `crypto`, no dependency). Until a password is
  set, the web app refuses to serve and logs how to set one.
- **Sessions:** random 256-bit token in an `HttpOnly`, `Secure`, `SameSite=Lax`
  cookie (Lax, not Strict, so the dashboard link in a reminder email and the return
  from Cloudflare Access keep the session; the Origin check below covers form posts)
  *[Claude's call]*; server-side table `sessions` (hashed token, created, last seen, expiry 30 days
  sliding). Logout deletes the row. Changing the password ends all sessions.
- Every route except `/login` and the stylesheet/script requires a session; unauthenticated
  `GET` redirects to `/login`, other methods get 401/403.
- **CSRF:** every non-GET request's `Origin` (or `Referer`) must match the origin of
  `SUBTRACK_PUBLIC_URL`, which becomes required (startup stops without it); the `Host`
  header is not trusted, since behind `cloudflared` it depends on tunnel settings.
  For local use it is `http://127.0.0.1:4317`. *[Claude's call]*
- **Brute force:** after 5 failed logins in 15 minutes, further attempts wait (in-memory,
  per client IP from `CF-Connecting-IP` when present, else the socket address) with a
  delay; the response never says whether a delay applied.
- README section "Put Cloudflare Access in front" as a recommended extra layer.

### 4. Look and dashboard

The reference mock-up (owner, 2026-11-29) is the target. In words:

- **Header:** "Subscriptions", a sub-line "N subscriptions · <today>"; on the right a
  Monthly/Yearly segmented switch, a theme button (moon/sun) and a primary
  "+ Add subscription" button. A small logout link in the header.
- **Four stat cards:** *Monthly spend* (accent-filled; active and trial, normalised to a
  month; in Yearly mode ×12 with "per year"), *Active* (count, "Includes N trial"),
  *Due in 7 days* (sum of billed amounts, "N renewals, billed amounts"), *Stopped*
  (paused + cancelled at monthly equivalent, "N paused · N cancelled").
- **Left column:** a search box, a status select (All statuses, Active, Trial, Paused,
  Cancelled, Expired), a sort select (Next renewal, Name, Price high→low, Monthly cost),
  then category chips (All + one per category) above one card holding the subscription
  rows. Each row: an initial avatar with a bottom bar in the category colour; name;
  "Category · Cycle · renews 1 Dec" (or "trial ends 8 Dec", "resumes 12 Jan", "ends 10
  Dec"); a status badge; the billed amount, with "S$11.58 / mo" below it for
  non-monthly cycles; and a ⋯ menu (Edit, Pause/Resume, Cancel, Delete with
  confirmation). Stopped rows (paused, cancelled, expired) sit below the others, muted,
  with the price struck through.
- **Badges** always pair text with colour: "Renews in N days" (warning, when within the
  row's reminder window), "Trial", "Active", "Paused", "Cancelled" (danger), "Expired".
- **Right column:** "Where it goes — per month": a stacked bar and a legend with
  percentage and amount per category; then "Upcoming renewals — next 30 days" as small
  cards ("IN 2 DAYS / Netflix / S$19.98"); cards within 7 days are tinted warning.
- **Monthly/Yearly switch** changes every spend figure: the Monthly spend and Stopped
  cards, the "Where it goes" chart and legend, and the per-row normalised line
  ("/ mo" ↔ "/ yr"). Yearly figures are computed from the real price per year
  (weekly × 52, monthly × 12, quarterly × 4, yearly × 1), not monthly × 12, so a
  S$99.99/yr plan shows S$99.99; the server renders both values and the script swaps
  them. Billed amounts and "Due in 7 days" do not change. *[Claude's call]*
- **Footer note:** "Amounts in <currency>. Paused and cancelled subscriptions stay listed
  below active ones."
- **Category colours:** a fixed palette of five; the four categories with the highest
  monthly spend each get a colour, all others (and uncategorised) are grouped as
  "Other" in the chart and chips.
- **Tokens:** CSS custom properties for colour (background, surface, border, text,
  muted, accent, warning, danger, success, five category colours), radius, spacing
  scale and type scale, defined for light and dark. Dark follows the system unless the
  theme button chose one. Money uses `font-variant-numeric: tabular-nums`.
- **Behaviour without JS:** all rows render, server-sorted by next renewal; filters,
  sort, chips and the Monthly/Yearly switch are hidden or fall back to links with query
  parameters (builder's call). With JS they act instantly with no reload. Theme and
  Monthly/Yearly choice persist in `localStorage`.
- **Other pages** (add/edit, settings, login) use the same tokens: a centred card,
  labelled fields, inline errors, primary and secondary buttons.

## Delivery

Five Linear children of a new tracking parent, each blocked by the previous one:

1. Trial, paused and resume date: migration, types, validation, planning rules, runner,
   repo, plus the minimum form/list changes to set them.
2. Email notifier, environment settings, `EnvironmentFile` in `install-service`, README.
3. Login: `set-password`, sessions, middleware, CSRF and brute-force checks, login page
   (plain styling), logout.
4. Dashboard redesign: tokens, header, stat cards, list, side column, browser script.
5. Add/edit, settings and login pages in the new style; README screenshots text.

Manual acceptance by the owner: a real email arrives from the server; login works
through the Cloudflare hostname; both themes checked by eye against the mock-up.

## Left to the builder

- Exact token values, spacing and type scale, within the description above.
- How filters fall back without JS.
- Session table and helper structure; SQL for the table rebuild.
- Email body wording beyond the reminder line.

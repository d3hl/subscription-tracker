# Subscription Tracker — Design

Date: 2026-11-28
Status: approved by the owner on 2026-11-29

## Intent

A personal tool for one person on one Linux desktop. It answers two questions:

1. **What do my subscriptions cost me each month?**
2. **What is about to renew or expire, so I can cancel or renew in time?**

It succeeds if no renewal ever catches the owner by surprise and the monthly
total is always one glance away.

## Goals

- Keep a list of subscriptions: name, price, billing cycle, next renewal/expiry
  date, category, notes.
- Show the total monthly spend, with non-monthly plans normalised to a monthly
  figure (yearly ÷ 12, weekly × 52 ÷ 12, and so on), plus a breakdown by category
  and a list of upcoming renewals.
- Send a desktop notification N days before each renewal/expiry date. The default
  is 3 days, and each subscription can set its own value.
- Never lose a reminder: if the computer was off or the service wasn't running
  when a reminder came due, send it at the next check and say it is late.

## Non-goals (v1)

- User accounts, logins, sync between devices.
- Multiple currencies or exchange rates (one currency for the whole app).
- Importing from banks, emails or card statements.
- Mobile app, phone push, email or Telegram reminders.
- Price history or analytics beyond the current monthly total and breakdown.

## Anti-goals (failure even if it "works")

- A reminder that silently never fires.
- The same reminder arriving again and again (every hour, or at every restart).
- The dashboard reachable from other machines on the network.
- Losing the subscription list on upgrade or restart.

## Constraints

- Language: TypeScript, as the owner asked.
- Platform: Linux desktop with a freedesktop notification daemon (`notify-send`
  / libnotify available).
- Runs locally, offline, single user.

## Approaches considered

| Approach | Trade-off |
|---|---|
| A. CLI + systemd timer | Smallest; no background process. But no visual view of spending. |
| **B. Local web dashboard + background service (chosen)** | Pleasant at-a-glance view; one process serves the UI and sends reminders. Slightly more to build; a small service must run. |
| C. Electron desktop app | Most "app-like", native tray. Very heavy for the job; must be running to remind. |

**The owner picked B.** It gives a real view of monthly spend, reminders run with
no effort, and it is the easiest base for later sync or phone reminders.

## Decisions made with the owner

- Personal use, no account or sync in v1.
- Reminders are desktop notifications.
- Architecture B: a local web dashboard served by a background service.
- A reminder counts as delivered once the notification is shown. No
  acknowledgement step.
- A cancelled subscription keeps its end date, gets one "access ends" reminder,
  then becomes expired. Cancelled or expired subscriptions can be reactivated.

## Design (proposals marked *[Claude's call]* can be overridden)

### Shape

One Node.js process (`subtrack`) that:

1. serves the dashboard on `http://127.0.0.1:4317` (loopback only),
2. runs the reminder check at startup, then every hour,
3. stores data in a single SQLite file.

It runs as a **systemd user service** (`~/.config/systemd/user/subtrack.service`,
`WantedBy=default.target`), so it starts at login and the startup check covers
reminders missed while the machine was off. *[Claude's call]*

### Stack *[Claude's call]*

- Node.js 22 LTS or newer, TypeScript, ESM.
- HTTP + pages: Hono with server-rendered JSX and plain HTML forms. One language,
  no separate front-end build. A little progressive-enhancement JS is fine.
- Storage: SQLite through `better-sqlite3`, file at
  `$XDG_DATA_HOME/subtrack/subtrack.db` (default `~/.local/share/subtrack/`).
  Schema migrations are versioned and run automatically at startup.
- Notifications: spawn `notify-send` (no extra npm dependency).
- Tests: Vitest.

### Data model

`subscriptions`
- `id`
- `name` (required)
- `price_cents` (integer, required; never floats for money)
- `cycle`: `weekly` | `monthly` | `quarterly` | `yearly` *[Claude's call: these four cover almost everything]*
- `next_date` (ISO date): the next renewal or expiry date
- `auto_renews` (bool, default true)
- `reminder_days` (int, default 3)
- `category` (free text, optional, e.g. "Streaming", "Software")
- `notes` (optional)
- `status`: `active` | `cancelled` | `expired`
- `created_at`, `updated_at`

`reminders_sent`
- `subscription_id`, `due_date` (the `next_date` the reminder was for), `sent_at`
- Unique on (`subscription_id`, `due_date`), which is what stops duplicates.

`settings`: currency symbol (default `€`/`$`, set once), default `reminder_days`.

### Behaviour rules

- **Monthly equivalent:** weekly × 52/12, monthly × 1, quarterly ÷ 3, yearly ÷ 12.
  The total counts `active` subscriptions only. Display with 2 decimals.
- **Reminder check** (at startup and hourly), for each active or cancelled
  subscription:
  - if `today >= next_date − reminder_days` and no `reminders_sent` row exists for
    (`id`, `next_date`), send a notification and record it.
  - Wording: "Netflix renews in 3 days (10 Dec) — 15.99". If late:
    "Netflix renewed on 10 Dec (reminder missed while offline)".
- **Rolling forward:** when `today > next_date`:
  - `auto_renews = true` → advance `next_date` by whole cycles until it is in
    the future (clamping the day of month, e.g. 31 Jan → 28/29 Feb).
  - `auto_renews = false` → set `status = expired`.
  - Send any reminder owed for the old date first (late), then roll forward.
- **Delivery:** notifications are sent with critical urgency and no timeout, so
  they stay on screen until dismissed. A successful `notify-send` counts as
  delivered.
- **Quiet hours:** reminders are only sent between 09:00 and 21:00 local time. A
  reminder due outside that window waits for the first check inside it.
  *[Claude's call]*
- **Cancelling:** a "Cancel" action sets `status = cancelled`. It keeps its
  `next_date` as the end of paid access and stops rolling forward. It gets one
  reminder ("Netflix access ends on 10 Dec") on the same `reminder_days` rule.
  When the date passes, it becomes `expired`. Cancelled subscriptions are
  excluded from the monthly total and shown greyed out.
- **Reactivating:** the edit form can set a cancelled or expired subscription
  back to `active` with a new `next_date`.
- **Several missed cycles** (offline for weeks): send one late reminder for the
  most recent missed date, not one per cycle. *[Claude's call]*
- **Already due after rolling forward:** if the new `next_date` is already inside
  its reminder window, send that reminder in the same check. *[Claude's call]*
- **Window missed, renewal still ahead:** use the normal "renews in N days"
  wording. *[Claude's call]*
- Dates are local calendar dates in the machine's timezone. No times.

### Screens

```
┌ Subscriptions ────────────────────────── Monthly: 87.40 ┐
│ Upcoming (next 30 days)                                 │
│   ⚠ Netflix        10 Dec  (in 3 days)        15.99/mo  │
│     iCloud         22 Dec                      2.99/mo  │
│ By category: Streaming 41.97 · Software 35.44 · ...     │
├─────────────────────────────────────────────────────────┤
│ Name      Price   Cycle    Next date  Monthly  [Edit]   │
│ ...                                        [+ Add new]  │
└─────────────────────────────────────────────────────────┘
```

- **Dashboard** (`/`): monthly total, upcoming in the next 30 days, category
  breakdown, full table sorted by next date.
- **Add / Edit form**: all fields; validation (price > 0, date required).
- **Delete** with a confirmation; **Cancel** as a separate, gentler action.
- **Settings**: currency symbol, default reminder days.

### Operations

- `npm run build`, `npm start`; `subtrack install-service` writes and enables the
  systemd user unit. *[Claude's call]*
- Logs go to stdout (journald picks them up).
- If `notify-send` fails, log the error and **do not** record the reminder as
  sent, so the next check retries.
- Backup is copying the `.db` file. Mention this in the README.

### Testing

- Unit tests: monthly normalisation, rolling forward (including month-end
  clamping and leap years), the reminder decision (due, late, already sent).
- Notifier and clock are injected, so tests never call `notify-send` or depend
  on the real date.
- One integration test: the HTTP add → list → total flow against a temporary DB.

## Left to the builder

- Exact layout and styling (keep it simple and readable; dark-mode friendly is
  a plus).
- Project layout and module boundaries.
- Port conflict handling (fail with a clear message is fine).

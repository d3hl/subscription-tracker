# Subscription tracker v3: import from forwarded receipts

Status: draft, 2026-12-10. Builds on
[2026-11-29-server-redesign-design.md](2026-11-29-server-redesign-design.md) (v2, merged).
Where this document and v2 disagree, this one wins.

## Intent

The owner forgets to add new subscriptions and misses price changes. Both show up first
in email: a welcome or first receipt for something new, and a receipt or notice with a
different amount for something known. v3 reads those emails and **proposes** changes on
the dashboard; the owner confirms each one. Nothing in the subscription data changes
without a click.

The owner's mail is on ProtonMail, which offers no plain IMAP access without Proton Mail
Bridge. Instead, a Proton conditional forwarding rule sends billing mail to a separate,
dedicated mailbox, and subtrack reads that mailbox by IMAP.

## Goals

- A receipt or signup email from a service subtrack does not know becomes a
  **possible new subscription** finding.
- A receipt or price notice for a known service with a different amount becomes a
  **price change** finding.
- Every finding waits on the dashboard with Accept, Edit and Dismiss (new: Add…, which
  opens the prefilled new-subscription form, and Dismiss). Only Accept/Add changes data.
- The same email is never processed twice, and a failed check loses no email.

## Non-goals

- Cancellation detection, renewal-date correction from receipts, trial-ending detection.
- Reading attachments (PDF invoices). Text and HTML bodies only.
- Reading ProtonMail directly (Bridge) or receiving mail through Cloudflare.
- Currency conversion. subtrack keeps one currency (`settings.currencySymbol`).
- Backfilling history beyond what the owner forwards by hand.
- Storage changes beyond new tables/columns: SQLite stays (owner, 2026-12-10).

## Anti-goals

- Any subscription created, changed or deleted without the owner's click.
- Mailbox credentials or the Claude API key in the repository, the database, logs or
  pages. Email bodies in logs.
- An email marked processed (moved) before its result is stored in SQLite.
- Import failures that stop reminders or the web app.
- Sending anything to Claude besides what is listed under "What leaves the server".

## Constraints

- Stack stays: TypeScript, Hono JSX on the server, `better-sqlite3`, Vitest, Node ≥ 22,
  no front-end build, no external UI assets.
- Registered checks run `npm ci --ignore-scripts`: new dependencies must work without
  install scripts. Expected: an IMAP client (e.g. `imapflow`), a MIME parser (e.g.
  `mailparser` or `postal-mime`) and the Anthropic TypeScript SDK. Pure JS only.
- Migrations are append-only in `src/db/migrations.ts`. `tests/db/repo.test.ts` pins
  `PRAGMA user_version` to the migration count, so any task adding a migration must
  include that test file in its scope.
- Money is integer cents; dates are local `YYYY-MM-DD`.
- Tests never touch a real mailbox or the real Claude API: both sit behind interfaces
  with fakes, like the notifier today.

## Approaches

**Intake**

| Approach | Trade-off |
|---|---|
| **1. Dedicated mailbox read by IMAP on the hourly timer (chosen)** | Mail waits in the mailbox while subtrack is down; everything lives in subtrack. One more set of credentials. |
| 2. Cloudflare Email Routing → Email Worker → POST to subtrack | No mailbox, but a second deployable, a hole through Cloudflare Access, and mail lost while subtrack is down unless the Worker retries. |
| Proton Mail Bridge | Rejected earlier: a logged-in Bridge process on the server, paid-plan only. |

**Reading**

| Approach | Trade-off |
|---|---|
| A. Offline rules (sender domain + amount pattern) | Nothing leaves the server; misreads more amounts and cycles. |
| **B. Claude reads each email (chosen)** | Much better at amounts, cycles and odd layouts, and finds unknown services. Each forwarded email's text goes to the Claude API; needs an API key; small per-email cost. |
| Per-vendor templates | Rejected: only knows services already set up, so it cannot catch forgotten ones. |

**Applying**: ask first (chosen, owner) over automatic apply or a mix, because a
silently wrong price is the problem being solved.

## Design

### Owner setup (documented in README, not automated)

1. Create a dedicated mailbox with IMAP access (any provider).
2. In Proton: Settings → All settings → Proton Mail → Auto-reply and forward → add a
   conditional forwarding rule to that mailbox (billing senders or subjects with
   receipt/invoice/renewal/price). Proton auto-forwarding needs a paid plan, and
   forwarded copies are not end-to-end encrypted; keep the rule narrow.
3. Set the import settings in `~/.config/subtrack/env` and restart.

### Configuration

All optional; import is **off** unless the IMAP host, user, password and the API key are
set. A partial set refuses to start with a clear message, as SMTP does today.

- `SUBTRACK_IMAP_HOST`, `SUBTRACK_IMAP_PORT` (default 993), `SUBTRACK_IMAP_SECURE`
  (default `true`), `SUBTRACK_IMAP_USER`, `SUBTRACK_IMAP_PASS`
- `SUBTRACK_IMAP_MAILBOX` (default `INBOX`), `SUBTRACK_IMAP_DONE` (default
  `subtrack/processed`, created if missing)
- `SUBTRACK_ANTHROPIC_API_KEY`, `SUBTRACK_IMPORT_MODEL` (default: the current small
  Claude model, `claude-haiku-5-5`)

### Flow (each hourly tick, after reminders, independent of quiet hours)

Today `createChecker` in `src/service/runner.ts` returns early outside 09:00–21:00 and
is the scheduler's only job. Import is a second job on the same tick that runs at any
hour; only its notification (below) waits for the 09:00–21:00 window.

1. Connect by IMAP, list messages in `SUBTRACK_IMAP_MAILBOX`. Process at most 20 per
   tick, oldest first, one at a time, so a first-run backlog spreads over a few hours.
2. For each message: read `Message-ID` (fallback: hash of the raw message). If already
   in `imported_emails`, just move it to the done folder.
3. Parse MIME; take the plain text body (else HTML converted to text), truncated to a
   fixed limit. Store a row in `imported_emails` with status `received`.
4. Send to Claude (below). Store the extraction JSON and set status `read`, or
   `failed` with the error class; a failed row is retried next tick, up to 3 tries. After
   the third failure the stored text is deleted, the message is moved to
   `subtrack/failed`, and the dashboard shows "could not read" with sender, subject and
   error only.
5. Match (below) and store any finding. Then move the message to the done folder.
   The move happens only after the database commit; if the move fails, the next tick
   sees the stored `Message-ID` and only moves it.
6. Any IMAP or API error is logged (no bodies) and the tick ends; reminders and the web
   app are unaffected.

### What leaves the server

Sender address, subject, date and the truncated text body. No attachments, no other
headers, no subscription data. The request asks for a fixed JSON shape (builder's call:
tool use with a schema, or structured output):

```
{ kind: "receipt" | "price_change" | "signup" | "other",
  service: string | null, amount: number | null, currency: string | null,
  cycle: "weekly"|"monthly"|"quarterly"|"yearly" | null,
  effective_date: "YYYY-MM-DD" | null, confidence: "high" | "low" }
```

Output is validated with the existing domain validators; anything invalid is treated as
`other` with the raw response kept for debugging.

### Matching

- **Sender** is the domain of the `From` address. Fallback when that domain is the
  owner's own (Proton or the receipts mailbox domain, i.e. forwarding rewrote it): the
  first `Reply-To` domain, then the original sender parsed from a forwarded-message
  header block if present, else no domain (name match only). The owner checks this on
  the first real forwarded email (see Acceptance).
- New column `subscriptions.email_sender` (sender domain, nullable). Set when the owner
  accepts a finding for that subscription, and editable on the subscription form.
- Match order: `email_sender` equals the email's sender domain; else case-insensitive
  equality of `service` and subscription `name`. Cancelled/expired subscriptions match
  too (a receipt for a cancelled one is still worth seeing, as a price change finding
  with a "status: cancelled" note).
- `kind` other → no finding. `service` null → "could not read".
- Known service: `price_cents` is the price per the subscription's own cycle. If the
  email's `cycle` is null or equal, compare cents: same → no finding, different →
  **price change**. If the email's `cycle` differs → **price change** labelled
  "cycle differs: 120.00 / yr vs 10.00 / mo"; Accept then sets both price and cycle.
  Amount null → no finding.
- Unknown service + receipt/signup → **new subscription**, even with null amount or
  cycle (the Add… form leaves those blank).
- `confidence: low` never suppresses a finding; it shows a "check this" label.
- Currency: Claude returns an ISO 4217 code. The owner's currency is derived from
  `settings.currencySymbol` with a small symbol→code map (€ EUR, $ USD, £ GBP, ¥ JPY,
  S$ SGD, …); an unmapped symbol or a null code counts as same. A finding in a different
  currency is marked "currency differs" and offers only Edit and Dismiss, never Accept.
- One open finding per target per kind: target is `subscription_id` for known
  services, sender domain (else normalised service name) for unknown ones. A newer email
  replaces the older open finding and keeps a link to both emails.

### Storage (one new migration)

- `imported_emails(id, message_id UNIQUE, sender, subject, received_at, status,
  attempts, extraction_json, error, created_at)` — no body stored after a successful
  read (builder may keep the truncated text until then).
- `findings(id, email_id, subscription_id NULL, kind, service, amount_cents, currency,
  cycle, effective_date, state 'open'|'accepted'|'dismissed', created_at, decided_at)`.
- `subscriptions.email_sender TEXT NULL`.

### Dashboard

A "Found in email" card in the side column, shown only when there are open findings
or failed reads:

```
Found in email (2)
  Netflix   price 15.49 → 17.99   receipt, 3 Dec   [Accept] [Edit] [Dismiss]
  Raycast   new · 8.00 / month    welcome, 5 Dec   [Add…]   [Dismiss]
  1 email could not be read                                   [Details]
```

- Accept (price change): updates `price_cents` (and `cycle` when it differed) and sets
  `email_sender`. Same validation as an edit through the form. Status is never
  changed, also for a cancelled or expired subscription.
- Edit: opens the subscription form prefilled with the new values; saving it accepts
  the finding and sets `email_sender`, like Add….
- Add…: opens the new-subscription form prefilled (name, price, cycle, next date from
  `effective_date` plus one cycle, or today); saving sets `email_sender` and accepts.
- Dismiss: closes the finding; a future email can raise a new one.
- Deleting a subscription dismisses its open findings (`subscription_id` is a foreign
  key with the findings dismissed in the same transaction).
- All actions are POST forms behind login and the existing origin check; works without
  JavaScript.

### Notification

When a tick creates new findings and the notifier is configured, send one message
("2 new findings from email") with the dashboard link. Like reminders, it is sent only
between 09:00 and 21:00: findings created outside that window are announced on the
first tick inside it (a `notified_at` column on `findings`). Builder may
fold this into the reminder notifier.

## Acceptance

- Unit tests with fake IMAP and fake Claude cover every matching rule above, the
  move-after-commit order, retries to `subtrack/failed`, and the per-tick cap.
- Manual, by the owner: forward one real receipt through the Proton rule and confirm the
  stored sender domain is the vendor's, not Proton's. If it is not, the sender fallback
  rule needs revisiting before relying on domain matching.

## Left to the builder

- Library choice within the constraints, IMAP folder creation details, HTML-to-text.
- Prompt wording, body truncation limit (suggest ~8 kB), retry/backoff detail.
- Exact card styling within the v2 design tokens.
- Split into bounded tasks (suggested: storage + config; IMAP intake with fake;
  Claude extraction with fake; matching; dashboard card and actions; README).

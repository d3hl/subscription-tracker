# Email import (v3) Implementation Plan

> **For agentic workers:** in this repository each task below is one Linear child issue,
> implemented by the DeepSeek runner under the contract-master workflow, verified by
> Antigravity and merged by the Codex App. Do one task per issue; do not start the next.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Read receipts forwarded from ProtonMail to a dedicated IMAP mailbox, have Claude
extract service/price, and show "Found in email" findings the owner confirms.

**Architecture:** A second hourly job next to the reminder checker: IMAP adapter →
MIME parse → Claude extractor → pure matching → SQLite findings. Adapters sit behind
small interfaces with fakes in tests. The dashboard gets a findings card and POST actions.

**Tech Stack:** TypeScript (NodeNext), Hono JSX, better-sqlite3, Vitest, `imapflow`,
`postal-mime`, `@anthropic-ai/sdk`.

**Spec:** `docs/superpowers/specs/2026-12-10-email-import-design.md`

## Global Constraints

- Node ≥ 22; no front-end build; no external UI assets; pages work without JavaScript.
- New dependencies must install with `npm ci --ignore-scripts`: only `imapflow`,
  `postal-mime`, `@anthropic-ai/sdk` (all pure JS).
- Migrations append-only in `src/db/migrations.ts`; `tests/db/repo.test.ts` pins
  `user_version` to `MIGRATIONS.length`.
- Money is integer cents; dates local `YYYY-MM-DD`.
- No subscription changes without an owner click. No credentials or email bodies in logs.
- Tests never use a real mailbox or the real Claude API.
- Import is off unless `SUBTRACK_IMAP_HOST`, `SUBTRACK_IMAP_USER`, `SUBTRACK_IMAP_PASS`
  and `SUBTRACK_ANTHROPIC_API_KEY` are all set; a partial set is a `ConfigError`.
- Per tick: at most 20 messages, oldest first, sequentially; 3 tries then `subtrack/failed`.
- Default model `claude-haiku-5-5`; body truncated to 8000 characters before sending.

## Review Focus

1. **Crash between DB commit and IMAP move** → next tick finds the stored `Message-ID`
   and only moves the message; no duplicate finding (Task 5 test
   `moves an already stored message without re-reading`).
2. **Email without `Message-ID`** → key is `sha256:` + hex of the raw source; same
   message twice is still one row (Task 2 test `falls back to a source hash`).
3. **Forwarded mail whose `From` is the owner's own domain** → fallback to `Reply-To`,
   then forwarded header block, else null (Task 2 tests `senderDomain …`).
4. **Claude returns malformed or out-of-range JSON** (negative amount, unknown cycle,
   bad date) → treated as `other`, raw kept, no finding, no crash (Task 3 test
   `invalid output becomes other`).
5. **Unreachable IMAP or API during a tick** → error logged without secrets or bodies,
   reminders still run, web app unaffected (Task 5 test `import failure does not stop
   reminders`).

---

### Task 1: Storage and import configuration

**Files:**
- Modify: `src/db/migrations.ts` (append migration 4), `src/domain/types.ts`,
  `src/db/repo.ts`, `src/config.ts`
- Create: `src/db/imports.ts`
- Test: `tests/db/imports.test.ts`, `tests/db/repo.test.ts`, `tests/config.test.ts`

**Interfaces:**
- Produces:
  - `Subscription.emailSender: string | null`; `SubscriptionInput` gains optional
    `emailSender?: string | null` (create/update keep the stored value when omitted).
  - `type EmailStatus = 'received' | 'read' | 'failed'`
  - `type FindingKind = 'price_change' | 'new_subscription'`
  - `type FindingState = 'open' | 'accepted' | 'dismissed'`
  - `interface ImportedEmail { id; messageId; sender: string | null; senderDomain: string | null; subject; receivedAt; status: EmailStatus; attempts: number; text: string | null; extractionJson: string | null; error: string | null }`
  - `interface Finding { id; emailId; previousEmailId: number | null; subscriptionId: number | null; targetKey: string; kind: FindingKind; service: string; amountCents: number | null; currency: string | null; cycle: Cycle | null; effectiveDate: string | null; lowConfidence: boolean; cycleDiffers: boolean; currencyDiffers: boolean; state: FindingState; notifiedAt: string | null; createdAt; decidedAt: string | null }`
  - `createImportStore(db): ImportStore` with:
    `findEmail(messageId): ImportedEmail | undefined`,
    `insertEmail(e: Omit<ImportedEmail,'id'|'status'|'attempts'|'extractionJson'|'error'>): ImportedEmail`,
    `markRead(id, extractionJson)` (also sets `text = NULL`),
    `markFailed(id, error): number` (increments and returns attempts; at 3 sets `text = NULL`),
    `upsertFinding(draft: Omit<Finding,'id'|'previousEmailId'|'state'|'notifiedAt'|'decidedAt'>): Finding`
    (replaces the open finding with the same `kind` + `targetKey`, keeping its email in `previousEmailId`),
    `openFindings(): Finding[]`, `failedEmails(): ImportedEmail[]` (status failed, attempts ≥ 3),
    `decide(id, state: 'accepted' | 'dismissed', at)`, `dismissForSubscription(subId, at)`,
    `unnotified(): Finding[]`, `markNotified(ids, at)`.
  - `Repo.remove(id)` calls `dismissForSubscription` in the same transaction.
  - `interface ImportConfig { imap: { host; port; secure: boolean; user; pass; mailbox; doneFolder; failedFolder }; apiKey; model }`;
    `Config.import: ImportConfig | null`. Defaults: port 993, secure `true`, mailbox
    `INBOX`, done `subtrack/processed`, failed `subtrack/failed`, model `claude-haiku-5-5`.
    Env names as in the spec, plus none for `failedFolder` (fixed).

- [ ] **Step 1: Write failing tests**: `tests/db/imports.test.ts`: `insertEmail` then
  `findEmail` returns it; `message_id` unique (second insert throws); `markFailed` three
  times returns 3 and nulls `text`; `upsertFinding` twice for the same kind+targetKey
  leaves one open finding whose `previousEmailId` is the first email; `decide` moves it
  out of `openFindings`. `tests/db/repo.test.ts`: removing a subscription dismisses its
  open finding; created subscriptions have `emailSender === null`. `tests/config.test.ts`:
  no import vars → `import === null`; only `SUBTRACK_IMAP_HOST` set → throws
  `ConfigError` naming the missing keys; all four set → defaults above.
- [ ] **Step 2: Run** `npx vitest run tests/db tests/config.test.ts` — expect failures.
- [ ] **Step 3: Implement** migration 4: `ALTER TABLE subscriptions ADD COLUMN email_sender TEXT`;
  tables `imported_emails` and `findings` (columns per the interfaces, snake_case,
  `findings.subscription_id` REFERENCES subscriptions(id), `UNIQUE(message_id)`), then
  the store, repo mapping and config parsing.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit` — all pass.
- [ ] **Step 5: Commit** `feat: storage and configuration for email import`.

### Task 2: Mailbox adapter and email parsing

**Files:**
- Create: `src/import/mailbox.ts`, `src/import/parse.ts`
- Modify: `package.json`, `package-lock.json` (add `imapflow`, `postal-mime`)
- Test: `tests/import/parse.test.ts`, `tests/import/mailbox.test.ts`

**Interfaces:**
- Consumes: `ImportConfig['imap']` (Task 1).
- Produces:
  - `interface RawMessage { uid: number; source: Buffer }`
  - `interface Mailbox { list(limit: number): Promise<RawMessage[]>; move(uid: number, folder: string): Promise<void>; close(): Promise<void> }`
    (`list` returns oldest first; `move` creates the folder if missing and throws when
    `messageMove` returns `false`).
  - `openImapMailbox(cfg: ImportConfig['imap']): Promise<Mailbox>` (imapflow,
    `getMailboxLock`, `fetch(range, { uid: true, source: true }, { uid: true })`).
  - `interface ParsedEmail { messageId: string; from: string | null; senderDomain: string | null; subject: string; receivedAt: string; text: string }`
  - `parseEmail(source: Buffer, ownDomains: string[]): Promise<ParsedEmail>` (postal-mime;
    `text` is `email.text` — postal-mime derives it from HTML when there is no plain part —
    truncated to 8000 chars).
  - `senderDomain(email: { from?: string; replyTo?: string[]; text: string }, ownDomains: string[]): string | null`
    — lowercased domain of `from`; if that is in `ownDomains`, first `replyTo` domain not
    in `ownDomains`; else the address on the first `From:` line inside a
    `---------- Forwarded message` / `-------- Original Message` block; else `null`.
  - `ownDomains` = `['proton.me', 'protonmail.com', 'pm.me']` plus the domain of
    `SUBTRACK_IMAP_USER` (export `ownDomainsFor(imapUser: string): string[]`).

- [ ] **Step 1: Write failing tests** with literal `.eml` strings: plain text receipt
  yields from, domain `netflix.com`, subject, text; HTML-only mail yields non-empty
  text; long body truncated to 8000; `falls back to a source hash` (no Message-ID →
  `sha256:<64 hex>`, stable for the same bytes); `senderDomain` cases: vendor From;
  own-domain From with vendor Reply-To; own-domain From with forwarded block; nothing →
  `null`. `mailbox.test.ts`: only `ownDomainsFor('me@receipts.example')` (the IMAP
  adapter itself is covered by the fake in Task 5; no network test).
- [ ] **Step 2: Run** `npx vitest run tests/import` — fail.
- [ ] **Step 3: Implement** both modules; add the two dependencies.
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` — pass.
- [ ] **Step 5: Commit** `feat: IMAP mailbox adapter and email parsing`.

### Task 3: Claude extractor

**Files:**
- Create: `src/import/extract.ts`
- Modify: `package.json`, `package-lock.json` (add `@anthropic-ai/sdk`)
- Test: `tests/import/extract.test.ts`

**Interfaces:**
- Consumes: `ParsedEmail` (Task 2), `Cycle` (domain).
- Produces:
  - `interface Extraction { kind: 'receipt' | 'price_change' | 'signup' | 'other'; service: string | null; amountCents: number | null; currency: string | null; cycle: Cycle | null; effectiveDate: string | null; confidence: 'high' | 'low' }`
  - `type Extractor = (email: ParsedEmail) => Promise<Extraction>`
  - `validateExtraction(raw: unknown): Extraction` — maps the model's `amount`
    (decimal) to cents with `Math.round(amount * 100)`; currency uppercased, must match
    `/^[A-Z]{3}$/` else `null`; invalid kind/cycle/date/negative amount/non-object →
    `{ kind: 'other', …nulls, confidence: 'low' }`.
  - `claudeExtractor(cfg: { apiKey: string; model: string }, client?: Pick<Anthropic, 'messages'>): Extractor`
    — one `messages.create` call with a single tool `record_email` whose input schema is
    the spec's JSON shape, `tool_choice: { type: 'tool', name: 'record_email' }`,
    `max_tokens` 512. The user message contains only sender, subject, date and text.
    API errors are rethrown as `Error` with the API key scrubbed from the message.

- [ ] **Step 1: Write failing tests** with a fake `client.messages.create`: the request
  contains sender, subject, date and text and nothing else from the email; a tool_use
  block `{kind:'receipt',service:'Netflix',amount:17.99,currency:'eur',cycle:'monthly',effective_date:'2026-12-03',confidence:'high'}`
  → `amountCents 1799`, `currency 'EUR'`; `invalid output becomes other` for amount
  `-5`, cycle `'daily'`, date `'03/12/2026'`, and a text-only reply; an error message
  containing the key is scrubbed.
- [ ] **Step 2: Run** `npx vitest run tests/import/extract.test.ts` — fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` — pass.
- [ ] **Step 5: Commit** `feat: Claude extraction for imported emails`.

### Task 4: Matching rules

**Files:**
- Create: `src/import/match.ts`
- Test: `tests/import/match.test.ts`

**Interfaces:**
- Consumes: `Extraction` (Task 3), `Subscription`, `Finding` draft shape (Task 1).
- Produces:
  - `currencyCodeFor(symbol: string): string | null` — map: `€ EUR`, `$ USD`, `US$ USD`,
    `£ GBP`, `¥ JPY`, `S$ SGD`, `A$ AUD`, `C$ CAD`, `CHF CHF`, `₹ INR`; else `null`.
  - `type MatchResult = { kind: 'none' } | { kind: 'unreadable' } | { kind: 'finding'; draft: FindingDraft }`
    where `FindingDraft` = the `upsertFinding` argument minus `emailId` and `createdAt`.
  - `match(x: Extraction, senderDomain: string | null, subs: Subscription[], currencySymbol: string): MatchResult`

  Rules (spec "Matching", in order): `other` → none; `service` null → unreadable; find
  sub by `emailSender === senderDomain`, else case-insensitive trimmed name equality
  (all statuses). Known: amount null → none; cycle null or equal and cents equal →
  none; otherwise `price_change` with `cycleDiffers = x.cycle !== null && x.cycle !== sub.cycle`,
  `targetKey = 'sub:' + id`. Unknown and kind receipt/signup/price_change →
  `new_subscription`, `targetKey = 'domain:' + senderDomain` or
  `'name:' + lowercased service`. `currencyDiffers` = both codes known and different.
  `lowConfidence = confidence === 'low'`.

- [ ] **Step 1: Write failing tests**, one per rule: same price → none; 15.49→17.99 →
  price_change; yearly 120.00 vs monthly 10.00 → price_change with cycleDiffers;
  null cycle, same cents → none; match by emailSender beats name; cancelled sub still
  matches; unknown signup with null amount → new_subscription with null amountCents;
  null service → unreadable; `USD` vs `€` → currencyDiffers; `USD` vs unmapped `kr` →
  not differs; low confidence flagged.
- [ ] **Step 2: Run** `npx vitest run tests/import/match.test.ts` — fail.
- [ ] **Step 3: Implement** as a pure function.
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` — pass.
- [ ] **Step 5: Commit** `feat: matching rules for email findings`.

### Task 5: Import job, scheduling, notification and README

**Files:**
- Create: `src/import/job.ts`
- Modify: `src/main.ts`, `src/service/scheduler.ts` (only if needed to run two jobs),
  `README.md`, `src/install-service.ts` (commented env lines for the new variables)
- Test: `tests/import/job.test.ts`, `tests/install-service.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `interface ImportResult { processed: number; findings: number; failed: number; notified: number }`
  - `createImporter(deps: { store: ImportStore; repo: Repo; openMailbox: () => Promise<Mailbox>; extract: Extractor; notify: Notifier | null; now: () => Date; ownDomains: string[]; doneFolder: string; failedFolder: string; log?: (m: string) => void }): () => Promise<ImportResult>`
    with the same in-flight guard as `createChecker`.
  - Per message (spec "Flow"): parse → existing row with status `read` → move to done
    only; else insert (if new) → extract → on error `markFailed`, at 3 move to failed
    folder, otherwise leave in mailbox → on success `markRead` → `match` → unreadable:
    `markFailed` with `error 'could not read'` to 3 at once → finding: `upsertFinding`
    → move to done. Stop the tick after 20 messages or on any IMAP error.
  - Notification: when `notify` is set and the hour is 9–20, send
    `notify('subtrack', 'N new findings from email')` for `unnotified()` and
    `markNotified`; failure is logged and retried next tick.
  - `main.ts`: when `config.import` is set, run the checker then the importer on each
    scheduler tick; each in its own try/catch.

- [ ] **Step 1: Write failing tests** with a fake `Mailbox` (array of `.eml` buffers +
  recorded moves) and fake `Extractor`: happy path creates one finding and moves to
  `subtrack/processed` after the row exists; `moves an already stored message without
  re-reading` (extractor not called); extractor throws 3 ticks in a row → message moved
  to `subtrack/failed`, row text null; 25 messages → 20 processed; `import failure does
  not stop reminders` (mailbox open throws; checker still sends); logs never contain
  the fake API key, IMAP password or body text; notification sent once at 10:00 and
  not at 22:00 (then sent on the next in-window tick).
- [ ] **Step 2: Run** `npx vitest run tests/import/job.test.ts` — fail.
- [ ] **Step 3: Implement** job and wiring; README section "Email import" covering the
  Proton conditional forwarding rule (paid plan; forwarded copies lose end-to-end
  encryption), the env variables, folders, and the manual sender-domain check.
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` — pass.
- [ ] **Step 5: Commit** `feat: hourly email import job`.

### Task 6: Dashboard findings card and actions

**Files:**
- Create: `src/web/findings.tsx`
- Modify: `src/web/app.tsx`, `src/web/dashboard.tsx`, `src/web/views.tsx`,
  `src/web/style.css.ts`
- Test: `tests/web/findings.test.ts`

**Interfaces:**
- Consumes: `ImportStore`, `Finding` (Task 1); `AppDeps` gains `imports: ImportStore | null`.
- Produces routes (all behind login and the origin check, redirect to `/` with 303):
  - `POST /findings/:id/accept` — price_change without `currencyDiffers` only: update
    `priceCents` (and `cycle` when `cycleDiffers`) and `emailSender`, status untouched;
    `decide(accepted)`. Otherwise 400.
  - `POST /findings/:id/dismiss` — `decide(dismissed)`.
  - `GET /findings/:id/edit` — subscription form prefilled with the finding's values
    (existing sub) or `GET /new?finding=:id` prefilled (new subscription; next date =
    `effectiveDate` plus one cycle, else today). Hidden `finding` field.
  - Saving `/new` or `/:id/edit` with a `finding` field sets `emailSender` from the
    finding's email and accepts the finding in the same request.
  - Subscription form gains an optional "Email sender domain" field.
- Card in the dashboard side column, only when there are open findings or failed
  emails; copy per the spec's mock-up: `Found in email (N)`, rows
  `Netflix  price 15.49 → 17.99  receipt, 3 Dec`, `Raycast  new · 8.00 / month`,
  labels `cycle differs`, `currency differs`, `check this`, `status: cancelled`, and
  `N email(s) could not be read` with sender, subject and error in a `<details>`.

- [ ] **Step 1: Write failing tests** with `app.request` like `tests/web/app.test.ts`:
  card hidden without findings; shows both rows; accept updates price and sets
  emailSender and leaves a cancelled status cancelled; accept on currencyDiffers → 400;
  dismiss hides it; add flow from a new_subscription finding creates the subscription
  with emailSender and accepts the finding; POST without session → login redirect;
  POST with foreign Origin → rejected.
- [ ] **Step 2: Run** `npx vitest run tests/web/findings.test.ts` — fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`, `npx tsc --noEmit` — pass.
- [ ] **Step 5: Commit** `feat: Found in email card and actions`.

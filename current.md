# Current project state

Updated: 2026-12-04. Source baseline: `7ddd59ebd63f64e9081056fcb919f414f434642f`
(PR #17), branch `feature/add-agent-instructions`. This snapshot is not a live task queue.

## Core objective and definition of done

Maintain subtrack: a single-user subscription dashboard with normalized spending,
upcoming renewals, trial/pause/resume states and reliable desktop or email reminders.
Serve Hono pages through a loopback service, with password login and optional HTTPS
Cloudflare tunnel. No multi-user accounts, bank imports or client framework.

This context setup is done when AGENTS.md, this snapshot, contextmap.md and decisions.md
contain verified repository facts, working navigation and explicit evidence limits.
Product work is done only when scoped acceptance and registered checks pass and the
manager records required review/owner acceptance. Do not reopen merged plan steps
because their historical markdown checkboxes remain unchecked.

## Evidence and active constraints

- Linear D3S-145 (v2) and D3S-152 (header/theme) read as Done. D3S-152's completion
  reports PR #17 merged at this baseline, 207 tests passing and owner theme approval.
  These are historical reports, not fresh local passes. No assigned Linear issue for
  this documentation request; HANDOFF is local and unsynced (manager-only writes).
- Fresh clean-copy verification in `/tmp/subtrack-verify-fmdV97`: offline lockfile
  installation succeeded (49 packages); `npm test` passed 16 suites / 207 tests;
  `./node_modules/.bin/tsc --noEmit` and `npm run build` passed without diagnostics.
  No product or lockfile changes needed. Existing checkout node_modules still lacks
  Nodemailer and its types; use a fresh disposable copy for verification.
  Manual service, mailbox, Cloudflare and browser checks not run this session.
- Node observed: 22.23.4. Manifest: Hono ^4.13.23, better-sqlite3 ^13.2.0,
  Nodemailer ^10.6.1, TypeScript ^7.0.2, Vitest ^5.1.2. Use package-lock.json
  for resolved versions. Strict NodeNext/ES2022; src-only typecheck, Hono JSX.
- Four billing cycles; five statuses: active, trial, paused, cancelled, expired.
  Integer stored cents; local YYYY-MM-DD dates; preserve anchorDay; reminders at
  startup/hourly only in [09:00,21:00), recorded after successful delivery.
- Append-only migrations (currently 3); no real DBs/credentials in Git. Loopback
  default 127.0.0.1:4317; code permits SUBTRACK_HOST override, policy restricts it.
  SUBTRACK_PUBLIC_URL is required; no password yields 503. No external UI assets.
- No task-specific pinned Contract Master bundle supplied for this direct request;
  source/digest verification is not claimed. Read sibling policies as unpinned
  reference only. Mem0 search failed. Do not infer missing workflow evidence.

## Immediate next steps / active plan

Beads is authoritative. These checkboxes are a review projection, not new assignments.

- [x] Inspect source, tests, plans, Linear completion records and local check results.
- [x] Initialize the four context files (Beads `subscription-tracker-0s9`).
- [x] Restore lockfile dependencies in a disposable verification copy;
  tests (207), typecheck and build pass (`subscription-tracker-noh`).
- [ ] At the next product task, obtain the assigned issue/latest HANDOFF and verify
  its pinned bundle source/digest before choosing a bounded sub-task.

## Stop and checkpoint conditions

Checkpoint after each bounded sub-task, before switching scope, and before ending.
Stop dependent execution for unclear acceptance/scope, conflicting evidence, missing
pinned context, unexpected test failure, secrets exposure or an approval boundary.
Investigate failures before retrying; three consecutive failures of the same test
require stopping that approach and recording evidence/next action in decisions.md.
No blind retries or opportunistic product fixes during documentation work.

Current state outranks history. When goals or evidence change, rewrite this file on disk—do not append corrections to chat.

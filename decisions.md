# Decisions, failed attempts and session handoffs

Selective history only. current.md governs present work; Beads owns task status.
Use the next unused ID, date entries, link evidence and keep raw logs out of this file.
Never copy credentials or private issue dumps. Supersede decisions explicitly.

## Record schemas

- Architectural decision: `[DEC-NNN] Title`; Date; Status (proposed/accepted/
  superseded + replacement ID); Context/evidence; Decision; Alternatives;
  Consequences; Revisit trigger.
- Failed attempt: `[FAIL-NNN] Title`; Date; Task/commit; Attempt/command;
  Observed result/exit; Cause (verified or hypothesis); Retry count; Recovery;
  Stop condition; Linked issue. Never call a hypothesis a proven root cause.
- Session handoff: `[HANDOFF-YYYY-MM-DD-NN]`; Role/owner; Task; Workspace/branch/
  commit; Completed; Files changed; Verification (commands/exits/counts);
  Blockers/approvals; Exact next action; Sync status. Manager posts Linear records.

## [DEC-001] Four context layers with existing workflow authority

Date: 2026-12-04. Status: accepted for this setup by the explicit user request.
Context: README.md already documents operations; AGENTS.md defines Contract Master,
agent roles and conservative Beads workflow. CLAUDE.md imports @AGENTS.md.
Decision: extend AGENTS.md for stable instructions; keep current.md as a rewritten
snapshot, contextmap.md as targeted navigation and this file as selective history.
Alternatives: replacing README would displace operator docs; duplicating all policies
in every file would increase drift and context size.
Consequences: Beads remains the queue; requested snapshot checkboxes are projections.
This request authorizes AGENTS.md editing despite its ordinary product-task exclusion.
Revisit when ownership or context entry points change.

## [DEC-002] Current implementation and acceptance outrank old roadmap checkboxes

Date: 2026-12-04. Status: accepted observation, not new product authorization.
Evidence: HEAD 7ddd59e; src/domain/types.ts, src/auth/, src/config.ts, src/web/;
Linear D3S-145 and D3S-152 both Done. D3S-145 records approval of the v2 design
on 2026-11-29 despite its file's draft header. D3S-152 completion reports PR #17,
207 historical passing tests and owner theme approval.
Decision: document implemented login, email, trial/paused and redesigned dashboard;
retain original constraints where compatible. Record configurable SUBTRACK_HOST as
implementation behavior while keeping loopback as policy.
Alternatives: repeating v1-only assumptions or treating unchecked plan steps as backlog.
Consequences: no invented outstanding v2 feature work or repeated owner theme task.
Revisit after a new assigned issue or conflicting current evidence.

## [FAIL-001] Baseline dependency installation lacks Nodemailer

Date: 2026-12-04. Task: subscription-tracker-0s9; baseline 7ddd59e.
Attempt: npm test → exit 1; 15 suites / 203 tests pass; notifier suite fails before
collecting tests with Cannot find package 'nodemailer'. Direct local tsc --noEmit →
exit 1, TS2307 at src/service/notifier.ts:3.
Cause: local dependency installation lacks a dependency declared by package.json and
package-lock.json. This is not evidence of a product logic regression.
Retry count: test once; compiler repeated once to capture its standalone exit code.
Recovery: subscription-tracker-noh tracks restoring lockfile dependencies in a
sanctioned disposable verification copy, then tests/typecheck/build. No installation,
network fetch, dependency upgrade or product patch attempted in this documentation task.
Stop: do not change code or loop failed checks to compensate for stale dependencies.

## [HANDOFF-2026-12-04-01]

Role: Codex, direct user-authorized documentation setup. Task: subscription-tracker-0s9.
Workspace: subscription-tracker; branch feature/add-agent-instructions; baseline
7ddd59ebd63f64e9081056fcb919f414f434642f. No commits/pushes/merges performed.
Completed: inspected source/tests/configuration, v1/v2 designs/plans and Linear
D3S-145/D3S-152 records; initialized the four context layers.
Files changed: AGENTS.md; current.md; contextmap.md; decisions.md; automatic
.beads/issues.jsonl task export. README.md and
CLAUDE.md unchanged (the latter imports AGENTS.md); product/docs/CI unchanged.
Verification: baseline test/compiler failures above; documentation links and diff
whitespace checked before handoff. Build and real service/mailbox/browser checks not run.
Blockers: no dispatched task/bundle supplied; no current source/digest verification
claimed. Sibling Contract Master policies read as unpinned reference only. Mem0 search
failed. Historical bundle digest in Linear is evidence for the old task, not this one.
Next action: inspect Beads subscription-tracker-noh, restore lockfile dependencies in
a permitted temporary copy, run npm test, typecheck and build, then rewrite current.md.
Sync: local handoff only; not posted to Linear because only the manager writes it.

## [HANDOFF-2026-12-04-02]

Role: Codex. Task: subscription-tracker-noh; direct user request to check the dependency
blocker. Same workspace/branch/baseline as prior handoff.
Cause confirmed: nodemailer 10.6.1 and @types/nodemailer 8.0.2 are declared/locked but
absent in the checkout installation. No source defect or lockfile change was needed.
Recovery: copied package/lock/configs, src and tests into task-owned scratch directory
/tmp/subtrack-verify-fmdV97. Ran npm ci --offline --ignore-scripts --no-audit --no-fund
--logs-max=0 --prefix /tmp/subtrack-verify-fmdV97: exit 0, 49 packages installed from
cache, no network calls. SQLite prebuild in the locked package works without scripts.
Verification in that copy: npm test passed 16 suites / 207 tests; local tsc --noEmit
and npm run build passed, no diagnostics; combined command exited 0.
FAIL-001 resolved for clean-copy verification; existing checkout node_modules remains
stale. Use disposable verification copies as repository guidance requires.
Files updated: current.md, contextmap.md, decisions.md and automatic Beads export.
No product, dependency manifest or lockfile changes. No commits, pushes or live service
operations. Next action: obtain scoped issue/bundle when new product work is assigned.
Sync: local handoff only; no Linear writes (manager-only). Real delivery/browser checks
remain not run. Temporary verification directory retained as evidence.

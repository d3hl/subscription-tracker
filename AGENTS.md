# Repository directory

Before planning or editing, explicitly read:

- This file, the approved design
  `docs/superpowers/specs/2026-11-28-subscription-tracker-design.md` and the
  implementation plan `docs/superpowers/plans/2026-11-28-subscription-tracker.md`
  (its Global Constraints and Review Focus apply to every task).
- The issue and latest HANDOFF from Linear.
- The task's read-only Contract Master bundle; verify recorded source/digest.
- Shared workflow, security and contract guidance inside that bundle.

Product code, tests and API contracts live here. Shared automation policies live
in contract-master. Follow the task's allowed scope, acceptance and required checks.
`AGENTS.md`, `docs/` and CI configuration are outside every task's scope.

## Commands

- Install: `npm ci`
- Tests: `npm test` (Vitest)
- Type check: `npx tsc --noEmit`
- Build: `npm run build`

The registered Contract Master checks `test` and `typecheck` run these in a
temporary copy of the working tree, so `node_modules` never lands in the checkout.
Requires Node.js 22 or newer.

## Rules

- Local, single-user, offline tool: the HTTP server binds `127.0.0.1` only.
- Never commit a real subscription database (`*.db`) or personal data; test data is
  fictional.
- Steps that need a desktop notification session (`notify-send`) or a running service
  are manual checks for the owner; report them as not run, never as passed.

Work test-first: for each plan step, write the failing test, run it and see it fail,
make the smallest change that passes, then run the required checks. Report check
output as evidence; never claim a check passed without running it. When a test
fails unexpectedly, find the cause before changing code.
Claude investigates and plans; DeepSeek implements and tests; Codex independently
verifies, reviews and merges. Send results to the coordinator. Only the manager
writes Linear. Humans handle escalations.

# Progressive Context Shaping — stable instructions

This section is the agent entry point; README.md remains the operator guide.
The owner explicitly authorized this context initialization on 2026-12-04,
including this AGENTS.md edit. It does not widen future product-task scope.
CLAUDE.md imports @AGENTS.md, so these rules apply there without duplicating them.

## Mandatory execution loop

1. **Initialize:** Read README.md → current.md → consult contextmap.md.
   Load only the mapped files needed for the selected sub-task. For product work,
   also read the designs/plans and the assigned issue/latest HANDOFF required below.
   Run `bd prime` and inspect the relevant Beads issue. Validate a dispatched task's
   read-only Contract Master bundle against its recorded source SHA and canonical
   SHA-256 digest before executing it; a sibling worktree is not a verified bundle.
2. **Execute:** Work on one bounded sub-task. Preserve module boundaries and
   acceptance criteria. Write and run a failing test before changing product behavior;
   make the smallest change and run the relevant tests and required checks.
3. **Checkpoint:** Rewrite current.md with the actual state, evidence and next action.
   Record meaningful failed attempts in decisions.md; stop on unresolved ambiguity or
   errors rather than accumulating speculative changes. Send the coordinator a HANDOFF;
   only the manager writes Linear. Local handoffs must state when unsynced.

## Operational quality

- TypeScript strict ESM, Node >=22, NodeNext imports with `.js` suffixes; server
  rendered Hono JSX, no separate frontend framework or asset build.
- Keep domain logic free of I/O. Inject clocks, notification transports and storage
  dependencies. Database migrations are append-only; preserve month-end anchors,
  reminder deduplication, retry ordering and local calendar dates.
- Stored prices are integer cents. Monthly normalization can yield fractional cents;
  round at presentation/summary boundaries as the existing code does.
- `npm ci` installs the lockfile; `npm test` runs Vitest; `npx tsc --noEmit`
  typechecks src; `npm run build` compiles to dist. No linter/formatter script is
  configured. Do not invent a lint gate or treat typechecking as test compilation.
- Prefer registered Contract Master checks in disposable copies. Do not assume
  existing node_modules or dist are current. Record command, exit code, counts,
  commit and limitations. Owner-only service/mailbox/visual checks are not automated passes.
- Retain single-user authentication, origin validation and loopback deployment.
  Current code supports SMTP and a Cloudflare tunnel; the older offline-only/no-login
  design describes v1, not the current implemented feature set. Never broaden the
  listen address from 127.0.0.1 without explicit approved scope.

## Action boundaries

Explicit human approval is required before spending money or provisioning billable
resources; deleting files outside a declared disposable scratch zone; production
releases/deployments; service installation/restart; changing live credentials or a
real database; or external network calls outside the approved task and destinations.
Read-only connected-source queries required by the task are sanctioned; they do not
sanction sending messages, email, uploading private data or making unrelated calls.
Explain destructive operations before executing them. Use task-owned scratch paths
under the system temporary directory and never treat the repository as scratch.
Commit, push, merge and Dolt remote sync require explicit authority; the conservative
Beads profile applies. Use 1Password Service Account references, never hardcoded secrets.
Never commit databases, personal subscription data, tokens or SMTP credentials.

## Context hygiene

current.md is the compact operational snapshot, contextmap.md routes targeted reads,
and decisions.md holds selective history. Beads owns task status; current.md checkboxes
are a review snapshot, not a second queue. Linear owns product acceptance and manager
handoffs. Current user instructions override historical records. Do not load all source,
all history or old plans by default. Consult decisions.md only for a relevant decision
or failure; keep raw logs, transcripts and credentials out of these four files.
At checkpoints, replace stale state rather than append contradictory updates. Keep
current.md to roughly one page and history entries brief, linking evidence instead.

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
Claude investigates and plans; DeepSeek implements and tests; Antigravity
independently verifies and reviews; the Codex GitHub App approves and merges.
Send results to the coordinator. Only the manager writes Linear. Humans handle
escalations.

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:46cd31e7 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   bd dolt push
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->

<!-- BEGIN BEADS CODEX SETUP: generated by bd setup codex -->
## Beads Issue Tracker

Use Beads (`bd`) for durable task tracking in repositories that include it. Use the `beads` skill at `.agents/skills/beads/SKILL.md` (project install) or `~/.agents/skills/beads/SKILL.md` (global install) for Beads workflow guidance, then use the `bd` CLI for issue operations.

### Quick Reference

```bash
bd ready                # Find available work
bd show <id>            # View issue details
bd update <id> --claim  # Claim work
bd close <id>           # Complete work
bd prime                # Refresh Beads context
```

### Rules

- Use `bd` for all task tracking; do not create markdown TODO lists.
- Run `bd prime` when Beads context is missing or stale. Codex 0.129.0+ can load Beads context automatically through native hooks; use `/hooks` to inspect or toggle them.
- Keep persistent project memory in Beads via `bd remember`; do not create ad hoc memory files.

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.
<!-- END BEADS CODEX SETUP -->

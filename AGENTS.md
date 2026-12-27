# Subscription Tracker

Read the assigned Linear issue and latest handoff, then consult [README.md](README.md)
for current behavior and setup. Use the relevant design and plan under
[docs/superpowers](docs/superpowers) for context. [decisions.md](decisions.md) records
historical decisions. Linear tracks work. Keep changes within the issue scope.

## Commands

Use Node.js 22 or newer. CI uses 22.23.2.

- `npm ci --ignore-scripts` installs from the lockfile in a clean checkout.
- `npm run build` typechecks `src/` and compiles it to `dist/`.
- `npm test` runs Vitest.
- `npm run dev` starts the local service. Use a disposable database and fictional data.

Run automated checks on the isolated worker or in GitHub Actions. Record the
tested commit, commands, results and any checks left to the owner. The
**Subscription Tracker CI** GitHub Actions check runs for PRs targeting `main`
and for pushes to `main`. The owner reviews authentication, database migrations
and check changes, and merges PRs.

## Product and safety rules

- Keep TypeScript strict and use `.js` suffixes for NodeNext imports. Keep domain
  logic free of I/O and preserve local calendar dates, month-end anchors,
  reminder deduplication and retry ordering.
- Store prices as integer cents and round normalized amounts at the presentation
  boundary. Add database migrations in order without rewriting applied ones.
- Preserve single-user authentication, origin validation and the `127.0.0.1`
  listener. Keep credentials, real subscriptions and databases out of Git,
  tests and CI. Use 1Password references for production secrets.
- The owner handles service installation, restart and deployment, real database
  operations, live email and mailbox checks, Cloudflare login, desktop
  notifications and browser checks of both themes. Report these as pending
  until the owner runs them.
- A PR must fix any documentation it makes inaccurate. Preserve historical
  decisions and designs as records of their time.

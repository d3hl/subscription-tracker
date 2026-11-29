# subtrack

A single-user subscription tracker that runs as a small server app: a web
dashboard with monthly spend and upcoming renewals, behind a password login,
reached through Cloudflare, plus a background service that emails reminders
before each renewal or expiry. Desktop notifications with `notify-send` remain
an option when it runs on a local machine; by default the web server listens on
`127.0.0.1` only.

## Install

Requires Node.js 22 or newer.

```sh
npm ci && npm run build && node dist/main.js install-service
```

`install-service` creates `~/.config/subtrack/env` with mode `0600` if it does
not exist yet (holding every setting commented out), writes
`~/.config/systemd/user/subtrack.service`, runs `systemctl --user daemon-reload`
and enables and starts the service with
`systemctl --user enable --now subtrack.service`.

## Use

Open http://127.0.0.1:4317 in a browser. You need a password before the app
will answer (see below).

- `SUBTRACK_HOST` changes the listen address (default `127.0.0.1`).
- `SUBTRACK_PORT` changes the port (default `4317`).
- `SUBTRACK_DB` changes the database file (default
  `~/.local/share/subtrack/subtrack.db`, or
  `$XDG_DATA_HOME/subtrack/subtrack.db`).
- `SUBTRACK_PUBLIC_URL` is required: the site's origin, either `http` or
  `https`, with no path, for example `http://127.0.0.1:4317` or
  `https://subs.example.test`. The app refuses to start without it, and it must
  match the address your browser uses: every form post is rejected unless its
  `Origin` (or `Referer`) equals this origin.

## Password and login

Before the first start, and after upgrading from a version without a login, set
the password. Without one, every page answers 503 with a reminder to set it:

```sh
node dist/main.js set-password
```

While developing you can run `npm run dev -- set-password` instead. The command
asks for the password twice without echo, needs at least 12 characters, and
signs out every existing session when it changes the password. The password is
stored only as a salted scrypt hash in the database.

Log in at `/login`. The session lasts 30 days from the last request and is kept
in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when `SUBTRACK_PUBLIC_URL` is
`https`). "Log out", or setting a new password, ends it.

## Run on a server

The same install works on a server. After `install-service`:

1. Edit `~/.config/subtrack/env` (the installer created it with mode `0600`;
   uncomment the lines you need and set their values).
2. Set `SUBTRACK_PUBLIC_URL` to the address you will open, for example
   `SUBTRACK_PUBLIC_URL=https://subs.example.test`. It is required.
3. Set `TZ` there, for example `TZ=Asia/Singapore`. Reminder dates and quiet
   hours use the server's local time.
4. Set the login password (see "Password and login") before the first start,
   and again after upgrading from a version without a login.
5. Run `loginctl enable-linger $USER` so the user service keeps running when
   you are logged out.
6. Restart the service with `systemctl --user restart subtrack`.

Every page and action needs a login; the app is meant to be reached through
HTTPS. The next section shows the supported setup.

## Behind Cloudflare

Run `cloudflared` on the same server as subtrack and point the tunnel at the
loopback service:

- The tunnel's service is `http://127.0.0.1:4317`; Cloudflare provides HTTPS.
- Keep `SUBTRACK_HOST` at `127.0.0.1`. Do not expose the port directly.
- Set `SUBTRACK_PUBLIC_URL` to the Cloudflare hostname, for example
  `https://subs.example.test` (no path). Form posts are rejected if the origin
  does not match.
- Recommended: put Cloudflare Access in front of the hostname as a second
  layer. The session cookie is `SameSite=Lax` so returning from Access keeps
  your login.
- The login throttle keys failed attempts on the `CF-Connecting-IP` header
  (else the socket address): after 5 failures in 15 minutes each further
  attempt waits 3 seconds. Responses never reveal the wait.

## Email reminders

To send reminders by email instead of desktop notifications, set
`SUBTRACK_NOTIFIER=email` and these values in `~/.config/subtrack/env`:

- `SUBTRACK_SMTP_HOST` — SMTP server host name (required).
- `SUBTRACK_SMTP_PORT` — SMTP port (default `587`).
- `SUBTRACK_SMTP_SECURE` — `true` for implicit TLS, `false` for STARTTLS
  (default `false`).
- `SUBTRACK_SMTP_USER` and `SUBTRACK_SMTP_PASS` — set both or neither.
- `SUBTRACK_MAIL_FROM` — sender address, for example
  `subtrack <bot@example.test>` (required).
- `SUBTRACK_MAIL_TO` — recipient address (required).
- `SUBTRACK_PUBLIC_URL` — required; the site origin, also used as the link to
  the dashboard at the end of each email.

The subject is the reminder title plus its summary, and the body is plain text
with the reminder line. A reminder is recorded as sent only after the mail
server accepts the email; if sending fails, the error is logged and the
reminder is retried at the next hourly check. Quiet hours (09:00–21:00) use the
server's `TZ`. The SMTP password lives only in the environment file; never put
it in the repository.

## Logs

```sh
journalctl --user -u subtrack -f
```

## Backup

Stop the service first, then copy `~/.local/share/subtrack/subtrack.db`
somewhere safe. If you copy it while the service is running, copy the
`subtrack.db-wal` file too.

## Reminders

Reminders are sent at startup and then every hour, but only during quiet hours:
09:00–21:00 local time. By default they fire 3 days before a renewal or expiry;
each subscription can set its own reminder days.

## Desktop notifications

This section applies when `SUBTRACK_NOTIFIER` is `notify-send`, the default.
The service calls `notify-send`, which needs a session bus address. Check it
with:

```sh
systemctl --user show-environment | grep DBUS
```

The output must include `DBUS_SESSION_BUS_ADDRESS`; otherwise notifications
fail. A failure is logged and retried on the next check, so no reminder is
lost.

## Manual checks

These checks need a real mailbox, Cloudflare and a browser, so the owner runs
them by hand:

- A real reminder email arrives from the server.
- Login works through the Cloudflare hostname.
- Both themes (light and dark) match the mock-up.

## Development

```sh
npm test
npx tsc --noEmit
npm run dev
```

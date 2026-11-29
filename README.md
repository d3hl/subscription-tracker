# subtrack

A local, single-user subscription tracker: a web dashboard with monthly spend
and upcoming renewals, plus a background service that sends reminders before
each renewal or expiry. It runs offline on your machine or on your own server;
by default the web server listens on `127.0.0.1` only.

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

Open http://127.0.0.1:4317 in a browser.

- `SUBTRACK_HOST` changes the listen address (default `127.0.0.1`).
- `SUBTRACK_PORT` changes the port (default `4317`).
- `SUBTRACK_DB` changes the database file (default
  `~/.local/share/subtrack/subtrack.db`, or
  `$XDG_DATA_HOME/subtrack/subtrack.db`).

## Run on a server

The same install works on a server. After `install-service`:

1. Edit `~/.config/subtrack/env` (the installer created it with mode `0600`;
   uncomment the lines you need and set their values).
2. Set `TZ` there, for example `TZ=Asia/Singapore`. Reminder dates and quiet
   hours use the server's local time.
3. Run `loginctl enable-linger $USER` so the user service keeps running when
   you are logged out.
4. Restart the service with `systemctl --user restart subtrack`.

**The app has no login yet.** Keep `SUBTRACK_HOST` at `127.0.0.1` and do not
expose it through a tunnel, a reverse proxy or any other route until login
exists.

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
- `SUBTRACK_PUBLIC_URL` — optional; when set, each email ends with a link to
  the dashboard.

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

## Development

```sh
npm test
npx tsc --noEmit
npm run dev
```

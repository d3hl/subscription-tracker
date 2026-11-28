# subtrack

A local, single-user subscription tracker: a web dashboard with monthly spend
and upcoming renewals, plus a background service that sends desktop reminders
before each renewal or expiry. Everything runs offline on your machine; the web
server listens on `127.0.0.1` only.

## Install

Requires Node.js 22 or newer.

```sh
npm ci && npm run build && node dist/main.js install-service
```

`install-service` writes `~/.config/systemd/user/subtrack.service`, runs
`systemctl --user daemon-reload` and enables and starts the service with
`systemctl --user enable --now subtrack.service`.

## Use

Open http://127.0.0.1:4317 in a browser.

- `SUBTRACK_PORT` changes the port (default `4317`).
- `SUBTRACK_DB` changes the database file (default
  `~/.local/share/subtrack/subtrack.db`, or
  `$XDG_DATA_HOME/subtrack/subtrack.db`).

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

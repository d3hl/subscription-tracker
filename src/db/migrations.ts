import type Database from 'better-sqlite3';

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price_cents INTEGER NOT NULL CHECK(price_cents > 0),
    cycle TEXT NOT NULL CHECK(cycle IN ('weekly','monthly','quarterly','yearly')),
    next_date TEXT NOT NULL,
    anchor_day INTEGER NOT NULL,
    auto_renews INTEGER NOT NULL DEFAULT 1,
    reminder_days INTEGER NOT NULL DEFAULT 3,
    category TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled','expired')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE reminders_sent (
    subscription_id INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY(subscription_id, due_date)
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  `,
  `
  CREATE TEMP TABLE _subtrack_seq AS
    SELECT seq FROM sqlite_sequence WHERE name = 'subscriptions';

  CREATE TABLE subscriptions_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price_cents INTEGER NOT NULL CHECK(price_cents > 0),
    cycle TEXT NOT NULL CHECK(cycle IN ('weekly','monthly','quarterly','yearly')),
    next_date TEXT NOT NULL,
    anchor_day INTEGER NOT NULL,
    auto_renews INTEGER NOT NULL DEFAULT 1,
    reminder_days INTEGER NOT NULL DEFAULT 3,
    category TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','trial','paused','cancelled','expired')),
    resume_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  INSERT INTO subscriptions_new (
    id, name, price_cents, cycle, next_date, anchor_day, auto_renews,
    reminder_days, category, notes, status, resume_date, created_at, updated_at
  )
  SELECT
    id, name, price_cents, cycle, next_date, anchor_day, auto_renews,
    reminder_days, category, notes, status, NULL, created_at, updated_at
  FROM subscriptions;

  DROP TABLE subscriptions;
  ALTER TABLE subscriptions_new RENAME TO subscriptions;

  UPDATE sqlite_sequence
  SET seq = (SELECT seq FROM _subtrack_seq)
  WHERE name = 'subscriptions'
    AND EXISTS (SELECT 1 FROM _subtrack_seq)
    AND (SELECT seq FROM _subtrack_seq) > seq;

  INSERT INTO sqlite_sequence (name, seq)
  SELECT 'subscriptions', (SELECT seq FROM _subtrack_seq)
  WHERE EXISTS (SELECT 1 FROM _subtrack_seq)
    AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'subscriptions');

  DROP TABLE _subtrack_seq;
  `,
  `
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
  `,
];

export function migrate(db: Database.Database): void {
  const current = db.pragma('user_version', { simple: true }) as number;

  db.transaction(() => {
    for (let version = current; version < MIGRATIONS.length; version += 1) {
      db.exec(MIGRATIONS[version]);
    }
    db.pragma(`user_version = ${MIGRATIONS.length}`);
  })();
}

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
  `
  ALTER TABLE subscriptions ADD COLUMN email_sender TEXT;

  CREATE TABLE imported_emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id TEXT NOT NULL UNIQUE,
    sender TEXT,
    sender_domain TEXT,
    subject TEXT NOT NULL,
    received_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','read','failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    text TEXT,
    extraction_json TEXT,
    error TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE findings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email_id INTEGER NOT NULL REFERENCES imported_emails(id),
    previous_email_id INTEGER REFERENCES imported_emails(id),
    subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
    target_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('price_change','new_subscription')),
    service TEXT NOT NULL,
    amount_cents INTEGER,
    currency TEXT,
    cycle TEXT CHECK(cycle IS NULL OR cycle IN ('weekly','monthly','quarterly','yearly')),
    effective_date TEXT,
    low_confidence INTEGER NOT NULL DEFAULT 0,
    cycle_differs INTEGER NOT NULL DEFAULT 0,
    currency_differs INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','accepted','dismissed')),
    notified_at TEXT,
    created_at TEXT NOT NULL,
    decided_at TEXT
  );

  CREATE UNIQUE INDEX findings_open_target ON findings(kind, target_key) WHERE state = 'open';
  CREATE INDEX findings_subscription ON findings(subscription_id);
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

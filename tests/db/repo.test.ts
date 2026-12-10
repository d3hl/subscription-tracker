import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { createImportStore } from '../../src/db/imports.js';
import { MIGRATIONS, migrate } from '../../src/db/migrations.js';
import { defaultDbPath, openDb } from '../../src/db/open.js';
import {
  type SubscriptionInput,
  createRepo,
} from '../../src/db/repo.js';

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'subtrack-'));
  tempDirs.push(dir);
  return dir;
}

function input(overrides: Partial<SubscriptionInput> = {}): SubscriptionInput {
  return {
    name: 'Streamly',
    priceCents: 1599,
    cycle: 'monthly',
    nextDate: '2026-12-10',
    autoRenews: true,
    reminderDays: 3,
    category: 'Streaming',
    notes: 'shared plan',
    ...overrides,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('createRepo', () => {
  it('round-trips every field through create and get', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input());

    expect(typeof created.id).toBe('number');
    expect(created).toEqual({
      id: created.id,
      name: 'Streamly',
      priceCents: 1599,
      cycle: 'monthly',
      nextDate: '2026-12-10',
      anchorDay: 10,
      autoRenews: true,
      reminderDays: 3,
      category: 'Streaming',
      notes: 'shared plan',
      status: 'active',
      resumeDate: null,
      emailSender: null,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    });
    expect(typeof created.createdAt).toBe('string');
    expect(created.createdAt.length).toBeGreaterThan(0);
    expect(typeof created.updatedAt).toBe('string');
    expect(created.updatedAt.length).toBeGreaterThan(0);

    expect(repo.get(created.id)).toEqual(created);
    expect(repo.get(9999)).toBeUndefined();
    db.close();
  });

  it('keeps emailSender through create and update unless explicitly changed', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);

    const plain = repo.create(input());
    expect(plain.emailSender).toBeNull();

    const created = repo.create(input({ emailSender: 'vendor.example.test' }));
    expect(created.emailSender).toBe('vendor.example.test');

    const kept = repo.update(created.id, input());
    expect(kept.emailSender).toBe('vendor.example.test');

    const cleared = repo.update(created.id, input({ emailSender: null }));
    expect(cleared.emailSender).toBeNull();
    db.close();
  });

  it('derives anchorDay from the day of month of nextDate', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input({ nextDate: '2026-01-31' }));
    expect(created.anchorDay).toBe(31);
    db.close();
  });

  it('lists subscriptions by nextDate then name', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    repo.create(input({ name: 'Zeta', nextDate: '2026-12-20' }));
    repo.create(input({ name: 'Beta', nextDate: '2026-12-10' }));
    repo.create(input({ name: 'Alpha', nextDate: '2026-12-10' }));

    expect(repo.list().map((sub) => sub.name)).toEqual([
      'Alpha',
      'Beta',
      'Zeta',
    ]);
    db.close();
  });

  it('keeps anchorDay on update unless nextDate changes', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input({ nextDate: '2026-01-31' }));

    const kept = repo.update(
      created.id,
      input({ nextDate: '2026-01-31', name: 'Streamly Plus' }),
    );
    expect(kept.anchorDay).toBe(31);
    expect(kept.name).toBe('Streamly Plus');

    const changed = repo.update(
      created.id,
      input({ nextDate: '2026-03-15' }),
    );
    expect(changed.nextDate).toBe('2026-03-15');
    expect(changed.anchorDay).toBe(15);
    db.close();
  });

  it('throws when updating an unknown subscription', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    expect(() => repo.update(9999, input())).toThrow('Subscription not found');
    db.close();
  });

  it('changes nextDate without touching anchorDay in setNextDate', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input({ nextDate: '2026-01-31' }));

    repo.setNextDate(created.id, '2026-02-28');

    const updated = repo.get(created.id);
    expect(updated?.nextDate).toBe('2026-02-28');
    expect(updated?.anchorDay).toBe(31);
    db.close();
  });

  it('exposes status changes through get', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input());

    repo.setStatus(created.id, 'cancelled');

    expect(repo.get(created.id)?.status).toBe('cancelled');
    db.close();
  });

  it('records a reminder once for a subscription and due date', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input());
    const sentAt = '2026-12-07T09:00:00.000Z';

    expect(repo.recordSent(created.id, '2026-12-10', sentAt)).toBe(true);
    expect(repo.recordSent(created.id, '2026-12-10', sentAt)).toBe(false);
    expect(repo.wasSent(created.id, '2026-12-10')).toBe(true);
    expect(repo.wasSent(created.id, '2027-01-10')).toBe(false);
    db.close();
  });

  it('removes the subscription and its reminder rows', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input());
    repo.recordSent(created.id, '2026-12-10', '2026-12-07T09:00:00.000Z');

    repo.remove(created.id);

    expect(repo.get(created.id)).toBeUndefined();
    expect(repo.wasSent(created.id, '2026-12-10')).toBe(false);
    expect(repo.list()).toEqual([]);
    db.close();
  });

  it('dismisses open findings when a subscription is removed', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const imports = createImportStore(db);
    const created = repo.create(input());
    const targetKey = 'sub:' + created.id;

    const firstEmail = imports.insertEmail({
      messageId: '<finding-1@example.test>',
      sender: 'billing@vendor.example.test',
      senderDomain: 'vendor.example.test',
      subject: 'Your receipt',
      receivedAt: '2026-12-01T10:00:00.000Z',
      text: 'Total 17.99',
    });
    const open = imports.upsertFinding({
      emailId: firstEmail.id,
      subscriptionId: created.id,
      targetKey,
      kind: 'price_change',
      service: 'Streamly',
      amountCents: 1799,
      currency: 'EUR',
      cycle: 'monthly',
      effectiveDate: '2026-12-03',
      lowConfidence: false,
      cycleDiffers: false,
      currencyDiffers: false,
      createdAt: '2026-12-01T10:05:00.000Z',
    });

    const secondEmail = imports.insertEmail({
      messageId: '<finding-2@example.test>',
      sender: 'billing@vendor.example.test',
      senderDomain: 'vendor.example.test',
      subject: 'Welcome',
      receivedAt: '2026-12-01T11:00:00.000Z',
      text: 'Welcome aboard',
    });
    const accepted = imports.upsertFinding({
      emailId: secondEmail.id,
      subscriptionId: created.id,
      targetKey,
      kind: 'new_subscription',
      service: 'Streamly',
      amountCents: null,
      currency: null,
      cycle: null,
      effectiveDate: null,
      lowConfidence: false,
      cycleDiffers: false,
      currencyDiffers: false,
      createdAt: '2026-12-01T11:05:00.000Z',
    });
    imports.decide(accepted.id, 'accepted', '2026-12-02T09:00:00.000Z');

    expect(() => repo.remove(created.id)).not.toThrow();

    expect(repo.get(created.id)).toBeUndefined();
    expect(imports.openFindings()).toEqual([]);

    const row = db
      .prepare('SELECT * FROM findings WHERE id = ?')
      .get(open.id) as Record<string, unknown>;
    expect(row.state).toBe('dismissed');
    expect(typeof row.decided_at).toBe('string');
    expect(row.subscription_id).toBeNull();
    db.close();
  });

  it('returns default settings on a fresh database', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    expect(repo.getSettings()).toEqual({
      currencySymbol: '$',
      defaultReminderDays: 3,
    });
    db.close();
  });

  it('persists saved settings for a new repo on the same database', () => {
    const db = openDb(':memory:');
    createRepo(db).saveSettings({
      currencySymbol: '\u20ac',
      defaultReminderDays: 5,
    });

    expect(createRepo(db).getSettings()).toEqual({
      currencySymbol: '\u20ac',
      defaultReminderDays: 5,
    });
    db.close();
  });
});

describe('migration 2', () => {
  it('migration_upgrades_v1', () => {
    const db = new Database(':memory:');
    db.exec(MIGRATIONS[0]);
    db.pragma('user_version = 1');

    const insert = db.prepare(`
      INSERT INTO subscriptions (
        id, name, price_cents, cycle, next_date, anchor_day, auto_renews,
        reminder_days, category, notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      2,
      'Active',
      1599,
      'monthly',
      '2026-12-10',
      10,
      1,
      3,
      'Streaming',
      'keep me',
      'active',
      '2026-11-01T00:00:00.000Z',
      '2026-11-02T00:00:00.000Z',
    );
    insert.run(
      5,
      'Cancelled',
      999,
      'yearly',
      '2027-01-05',
      5,
      0,
      7,
      null,
      'note',
      'cancelled',
      '2026-10-01T00:00:00.000Z',
      '2026-10-02T00:00:00.000Z',
    );
    insert.run(
      9,
      'Expired',
      500,
      'weekly',
      '2026-06-01',
      1,
      1,
      0,
      null,
      null,
      'expired',
      '2026-05-01T00:00:00.000Z',
      '2026-05-02T00:00:00.000Z',
    );
    db.prepare(
      'INSERT INTO reminders_sent (subscription_id, due_date, sent_at) VALUES (?, ?, ?)',
    ).run(2, '2026-12-10', '2026-12-07T09:00:00.000Z');

    insert.run(
      12,
      'Deleted',
      100,
      'monthly',
      '2026-12-20',
      20,
      1,
      3,
      null,
      null,
      'active',
      '2026-11-01T00:00:00.000Z',
      '2026-11-01T00:00:00.000Z',
    );
    db.prepare('DELETE FROM subscriptions WHERE id = ?').run(12);

    const beforeSubscriptions = db
      .prepare('SELECT * FROM subscriptions ORDER BY id')
      .all() as Array<Record<string, unknown>>;
    const beforeSent = db
      .prepare('SELECT * FROM reminders_sent ORDER BY subscription_id, due_date')
      .all() as Array<Record<string, unknown>>;

    migrate(db);

    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);

    const afterSubscriptions = db
      .prepare('SELECT * FROM subscriptions ORDER BY id')
      .all() as Array<Record<string, unknown>>;
    expect(
      afterSubscriptions.map((row) => {
        const {
          resume_date: _resumeDate,
          email_sender: _emailSender,
          ...rest
        } = row;
        return rest;
      }),
    ).toEqual(beforeSubscriptions);
    expect(afterSubscriptions.every((row) => row.resume_date === null)).toBe(
      true,
    );
    expect(afterSubscriptions.every((row) => row.email_sender === null)).toBe(
      true,
    );
    expect(
      db
        .prepare('SELECT * FROM reminders_sent ORDER BY subscription_id, due_date')
        .all(),
    ).toEqual(beforeSent);

    const created = createRepo(db).create(input());
    for (const row of beforeSubscriptions) {
      expect(created.id).toBeGreaterThan(row.id as number);
    }
    expect(created.id).toBeGreaterThan(12);
    db.close();
  });

  it('pause_and_activate', () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const created = repo.create(input({ nextDate: '2026-01-31' }));

    repo.pause(created.id, '2027-01-12');
    const paused = repo.get(created.id);
    expect(paused?.status).toBe('paused');
    expect(paused?.resumeDate).toBe('2027-01-12');
    expect(paused?.anchorDay).toBe(31);

    repo.activate(created.id, '2027-02-05');
    const activated = repo.get(created.id);
    expect(activated?.status).toBe('active');
    expect(activated?.nextDate).toBe('2027-02-05');
    expect(activated?.resumeDate).toBeNull();
    expect(activated?.anchorDay).toBe(31);
    db.close();
  });

  it('status_check', () => {
    const db = openDb(':memory:');
    const insert = db.prepare(`
      INSERT INTO subscriptions (
        name, price_cents, cycle, next_date, anchor_day, auto_renews,
        reminder_days, category, notes, status, created_at, updated_at
      ) VALUES ('Bogus', 100, 'monthly', '2026-12-10', 10, 1, 3, NULL, NULL, ?, '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')
    `);

    expect(() => insert.run('bogus')).toThrow();
    db.close();
  });
});

describe('migration 4', () => {
  it('upgrades a database at migration 3 keeping its subscriptions', () => {
    const db = new Database(':memory:');
    db.exec(MIGRATIONS[0]);
    db.exec(MIGRATIONS[1]);
    db.exec(MIGRATIONS[2]);
    db.pragma('user_version = 3');

    db.prepare(`
      INSERT INTO subscriptions (
        id, name, price_cents, cycle, next_date, anchor_day, auto_renews,
        reminder_days, category, notes, status, resume_date, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      3,
      'Streamly',
      1599,
      'monthly',
      '2026-12-10',
      10,
      1,
      3,
      'Streaming',
      'keep me',
      'active',
      '2027-01-10',
      '2026-11-01T00:00:00.000Z',
      '2026-11-02T00:00:00.000Z',
    );

    const before = db
      .prepare('SELECT * FROM subscriptions ORDER BY id')
      .all() as Array<Record<string, unknown>>;

    migrate(db);

    expect(MIGRATIONS.length).toBe(4);
    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);

    const after = db
      .prepare('SELECT * FROM subscriptions ORDER BY id')
      .all() as Array<Record<string, unknown>>;
    expect(
      after.map((row) => {
        const { email_sender: _emailSender, ...rest } = row;
        return rest;
      }),
    ).toEqual(before);
    expect(after.every((row) => row.email_sender === null)).toBe(true);

    const tables = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables).toContain('imported_emails');
    expect(tables).toContain('findings');
    db.close();
  });
});

describe('openDb', () => {
  it('creates missing directories, keeps data across reopen and does not rerun migrations', () => {
    const dir = tempDir();
    const dbPath = join(dir, 'nested', 'subtrack.db');

    expect(existsSync(join(dir, 'nested'))).toBe(false);

    const first = openDb(dbPath);
    expect(existsSync(join(dir, 'nested'))).toBe(true);
    expect(first.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);
    const created = createRepo(first).create(input());
    first.close();

    const second = openDb(dbPath);
    expect(second.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);
    expect(createRepo(second).get(created.id)?.name).toBe('Streamly');
    second.close();
  });
});

describe('defaultDbPath', () => {
  it('prefers SUBTRACK_DB', () => {
    expect(defaultDbPath({ SUBTRACK_DB: '/x/a.db' })).toBe('/x/a.db');
  });

  it('uses XDG_DATA_HOME when set', () => {
    expect(defaultDbPath({ XDG_DATA_HOME: '/d' })).toBe(
      '/d/subtrack/subtrack.db',
    );
  });

  it('falls back to HOME/.local/share', () => {
    expect(defaultDbPath({ HOME: '/h' })).toBe(
      '/h/.local/share/subtrack/subtrack.db',
    );
  });
});

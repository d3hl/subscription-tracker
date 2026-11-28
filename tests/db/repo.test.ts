import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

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

describe('openDb', () => {
  it('creates missing directories, keeps data across reopen and does not rerun migrations', () => {
    const dir = tempDir();
    const dbPath = join(dir, 'nested', 'subtrack.db');

    expect(existsSync(join(dir, 'nested'))).toBe(false);

    const first = openDb(dbPath);
    expect(existsSync(join(dir, 'nested'))).toBe(true);
    expect(first.pragma('user_version', { simple: true })).toBe(1);
    const created = createRepo(first).create(input());
    first.close();

    const second = openDb(dbPath);
    expect(second.pragma('user_version', { simple: true })).toBe(1);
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

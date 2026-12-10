import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createSessionStore } from '../../src/auth/sessions.js';
import { MIGRATIONS } from '../../src/db/migrations.js';
import { openDb } from '../../src/db/open.js';
import { createRepo } from '../../src/db/repo.js';

const t0 = new Date('2026-12-01T10:00:00Z');

function day(n: number): Date {
  return new Date(t0.getTime() + n * 86_400_000);
}

function fresh() {
  const db = openDb(':memory:');
  const store = createSessionStore(db);
  return { db, store };
}

describe('session store', () => {
  it('migration_3', () => {
    const db = openDb(':memory:');

    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length);
    const columns = (
      db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[]
    ).map((column) => column.name);
    expect(columns).toEqual(['token_hash', 'created_at', 'expires_at']);
    db.close();
  });

  it('no_password', () => {
    const { db, store } = fresh();

    expect(store.getPasswordHash()).toBeNull();
    db.close();
  });

  it('set_password', () => {
    const { db, store } = fresh();
    const repo = createRepo(db);

    store.setPassword('correct horse battery', t0);

    const stored = store.getPasswordHash();
    expect(stored).not.toBeNull();
    expect(stored).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(repo.getSettings()).toEqual({
      currencySymbol: '$',
      defaultReminderDays: 3,
    });
    db.close();
  });

  it('create_check', () => {
    const { db, store } = fresh();

    const token = store.create(t0);

    expect(store.check(token, t0)).toBe(true);
    db.close();
  });

  it('token_shape', () => {
    const { db, store } = fresh();

    expect(store.create(t0)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    db.close();
  });

  it('hash_only', () => {
    const { db, store } = fresh();

    const token = store.create(t0);

    const rows = db.prepare('SELECT * FROM sessions').all() as Record<
      string,
      unknown
    >[];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
    for (const row of rows) {
      for (const value of Object.values(row)) {
        expect(String(value)).not.toContain(token);
      }
    }
    db.close();
  });

  it('destroy', () => {
    const { db, store } = fresh();
    const token = store.create(t0);

    store.destroy(token);

    expect(store.check(token, t0)).toBe(false);
    db.close();
  });

  it('expiry', () => {
    const { db, store } = fresh();
    const token = store.create(t0);

    expect(store.check(token, day(31))).toBe(false);
    db.close();
  });

  it('sliding', () => {
    const { db, store } = fresh();
    const token = store.create(t0);

    expect(store.check(token, day(20))).toBe(true);
    expect(store.check(token, day(45))).toBe(true);
    db.close();
  });

  it('set_password_ends_all', () => {
    const { db, store } = fresh();
    const first = store.create(t0);
    const second = store.create(t0);

    store.setPassword('another horse battery', t0);

    expect(store.check(first, t0)).toBe(false);
    expect(store.check(second, t0)).toBe(false);
    db.close();
  });

  it('unknown', () => {
    const { db, store } = fresh();

    expect(store.check('nope', t0)).toBe(false);
    db.close();
  });
});

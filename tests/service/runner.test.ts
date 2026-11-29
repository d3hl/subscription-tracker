import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSessionStore } from '../../src/auth/sessions.js';
import { openDb } from '../../src/db/open.js';
import { type SubscriptionInput, createRepo } from '../../src/db/repo.js';
import type { Notifier } from '../../src/service/notifier.js';
import { createChecker } from '../../src/service/runner.js';
import { startScheduler } from '../../src/service/scheduler.js';
import { createApp } from '../../src/web/app.js';

function fake(failInitially = false): {
  notify: Notifier;
  calls: Array<[string, string]>;
  setFail(value: boolean): void;
} {
  const calls: Array<[string, string]> = [];
  let fail = failInitially;

  return {
    calls,
    notify: async (title, body) => {
      calls.push([title, body]);
      if (fail) {
        throw new Error('boom');
      }
    },
    setFail(value: boolean) {
      fail = value;
    },
  };
}

function at(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): () => Date {
  return () => new Date(year, month - 1, day, hour, minute);
}

function input(overrides: Partial<SubscriptionInput> = {}): SubscriptionInput {
  return {
    name: 'Streamly',
    priceCents: 1599,
    cycle: 'monthly',
    nextDate: '2026-12-10',
    autoRenews: true,
    reminderDays: 3,
    category: null,
    notes: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('createChecker', () => {
  it('sends_once', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    const sub = repo.create(input());
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: at(2026, 12, 7, 10, 0),
    });

    await expect(check()).resolves.toEqual({
      sent: 1,
      failed: 0,
      skippedQuietHours: false,
    });
    await expect(check()).resolves.toEqual({
      sent: 0,
      failed: 0,
      skippedQuietHours: false,
    });

    expect(notifier.calls.length).toBe(1);
    expect(notifier.calls[0][0]).toBe('Streamly');
    expect(repo.wasSent(sub.id, '2026-12-10')).toBe(true);
    db.close();
  });

  it('quiet_hours', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    const sub = repo.create(input());
    let clock = at(2026, 12, 7, 22, 30);
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: () => clock(),
    });

    await expect(check()).resolves.toEqual({
      sent: 0,
      failed: 0,
      skippedQuietHours: true,
    });
    clock = at(2026, 12, 7, 8, 59);
    await expect(check()).resolves.toEqual({
      sent: 0,
      failed: 0,
      skippedQuietHours: true,
    });
    expect(notifier.calls.length).toBe(0);
    expect(repo.wasSent(sub.id, '2026-12-10')).toBe(false);

    clock = at(2026, 12, 7, 9, 0);
    await expect(check()).resolves.toEqual({
      sent: 1,
      failed: 0,
      skippedQuietHours: false,
    });
    expect(notifier.calls.length).toBe(1);
    db.close();
  });

  it('failure_retries', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake(true);
    const sub = repo.create(input({ nextDate: '2026-12-05' }));
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: at(2026, 12, 7, 10, 0),
    });

    await expect(check()).resolves.toEqual({
      sent: 0,
      failed: 1,
      skippedQuietHours: false,
    });
    expect(repo.wasSent(sub.id, '2026-12-05')).toBe(false);
    expect(repo.get(sub.id)?.nextDate).toBe('2026-12-05');

    notifier.setFail(false);
    await expect(check()).resolves.toEqual({
      sent: 1,
      failed: 0,
      skippedQuietHours: false,
    });
    expect(repo.wasSent(sub.id, '2026-12-05')).toBe(true);
    expect(repo.get(sub.id)?.nextDate).toBe('2027-01-05');
    db.close();
  });

  it('late_then_roll', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    const sub = repo.create(input({ nextDate: '2026-12-05' }));
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: at(2026, 12, 7, 10, 0),
    });

    await expect(check()).resolves.toEqual({
      sent: 1,
      failed: 0,
      skippedQuietHours: false,
    });
    expect(repo.get(sub.id)?.nextDate).toBe('2027-01-05');

    const row = db
      .prepare(
        'SELECT COUNT(*) AS count FROM reminders_sent WHERE subscription_id = ? AND due_date = ?',
      )
      .get(sub.id, '2026-12-05') as { count: number };
    expect(row.count).toBe(1);
    db.close();
  });

  it('overlap', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    repo.create(input());
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: at(2026, 12, 7, 10, 0),
    });

    const a = check();
    const b = check();
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(notifier.calls.length).toBe(1);
    db.close();
  });

  it('edit_rearms', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    const base = input();
    const sub = repo.create(base);
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: at(2026, 12, 9, 10, 0),
    });

    await expect(check()).resolves.toEqual({
      sent: 1,
      failed: 0,
      skippedQuietHours: false,
    });

    repo.update(sub.id, { ...base, nextDate: '2026-12-12' });
    await expect(check()).resolves.toEqual({
      sent: 1,
      failed: 0,
      skippedQuietHours: false,
    });
    expect(notifier.calls.length).toBe(2);
    db.close();
  });

  it('activate_action', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    const sub = repo.create(
      input({
        status: 'trial',
        priceCents: 1298,
        nextDate: '2026-12-08',
        anchorDay: 8,
      }),
    );
    const activate = vi.spyOn(repo, 'activate');
    const check = createChecker({
      repo,
      notify: notifier.notify,
      now: at(2026, 12, 9, 10, 0),
    });

    await check();

    expect(activate).toHaveBeenCalledWith(sub.id, '2027-01-08');
    expect(repo.get(sub.id)?.status).toBe('active');
    expect(repo.get(sub.id)?.nextDate).toBe('2027-01-08');
    db.close();
  });

  it('manual_resume_no_false_late', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const notifier = fake();
    const sub = repo.create(
      input({
        status: 'paused',
        nextDate: '2026-10-05',
        anchorDay: 5,
        resumeDate: null,
      }),
    );
    const now = at(2026, 12, 1, 10, 0);
    const sessions = createSessionStore(db);
    const password = 'test password 123';
    sessions.setPassword(password, now());
    const app = createApp({
      repo,
      now,
      sessions,
      publicUrl: 'http://127.0.0.1:4317',
    });
    const login = await app.request('/login', {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:4317' },
      body: new URLSearchParams({ password }),
    });
    const cookie = /subtrack_session=([^;]+)/.exec(
      login.headers.get('set-cookie') ?? '',
    )?.[1];

    const response = await app.request(`/${sub.id}/resume`, {
      method: 'POST',
      headers: {
        Cookie: `subtrack_session=${cookie}`,
        Origin: 'http://127.0.0.1:4317',
      },
    });
    expect(response.status).toBe(302);
    expect(repo.get(sub.id)?.status).toBe('active');
    expect(repo.get(sub.id)?.nextDate).toBe('2026-12-05');
    expect(repo.get(sub.id)?.resumeDate).toBeNull();

    const check = createChecker({ repo, notify: notifier.notify, now });
    await check();
    expect(notifier.calls).toEqual([]);
    db.close();
  });
});

describe('startScheduler', () => {
  it('scheduler_runs_now_then_hourly', () => {
    vi.useFakeTimers();
    const check = vi.fn(async () => {});

    const scheduler = startScheduler(check);
    expect(check).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(3_600_000);
    expect(check).toHaveBeenCalledTimes(2);

    scheduler.stop();
    vi.advanceTimersByTime(3_600_000);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('scheduler_honours_interval', () => {
    vi.useFakeTimers();
    const check = vi.fn(async () => {});

    const scheduler = startScheduler(check, 1000);
    vi.advanceTimersByTime(2000);
    expect(check).toHaveBeenCalledTimes(3);
    scheduler.stop();
  });
});

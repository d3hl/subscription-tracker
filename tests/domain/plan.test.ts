import { describe, expect, it } from 'vitest';
import { planActions } from '../../src/domain/plan.js';
import type { Subscription } from '../../src/domain/types.js';

function sub(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 1,
    name: 'Streamly',
    priceCents: 1599,
    cycle: 'monthly',
    nextDate: '2026-12-10',
    anchorDay: 10,
    autoRenews: true,
    reminderDays: 3,
    category: null,
    notes: null,
    status: 'active',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function sentSet(...dates: string[]): (dueDate: string) => boolean {
  return (dueDate: string) => dates.includes(dueDate);
}

const neverSent = () => false;

describe('planActions', () => {
  it('due_in_window', () => {
    expect(planActions(sub(), '2026-12-07', neverSent, '$')).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-12-10',
        title: 'Streamly',
        body: 'renews in 3 days (10 Dec) — $15.99',
      },
    ]);
  });

  it('before_window', () => {
    expect(planActions(sub(), '2026-12-06', neverSent, '$')).toEqual([]);
  });

  it('already_sent', () => {
    expect(planActions(sub(), '2026-12-08', sentSet('2026-12-10'), '$')).toEqual(
      [],
    );
  });

  it('due_today', () => {
    expect(planActions(sub(), '2026-12-10', neverSent, '$')).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-12-10',
        title: 'Streamly',
        body: 'renews today (10 Dec) — $15.99',
      },
    ]);
  });

  it('late_auto_single', () => {
    expect(planActions(sub(), '2026-12-11', neverSent, '$')).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-12-10',
        title: 'Streamly',
        body: 'renewed on 10 Dec (reminder missed while offline)',
      },
      { kind: 'roll', nextDate: '2027-01-10' },
    ]);
  });

  it('late_auto_many_cycles', () => {
    const actions = planActions(
      sub({ cycle: 'weekly', nextDate: '2026-11-01', anchorDay: 1 }),
      '2026-11-25',
      neverSent,
      '$',
    );
    expect(actions).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-11-22',
        title: 'Streamly',
        body: 'renewed on 22 Nov (reminder missed while offline)',
      },
      { kind: 'roll', nextDate: '2026-11-29' },
    ]);
    expect(actions).toHaveLength(2);
  });

  it('rolled_into_window', () => {
    expect(
      planActions(
        sub({ cycle: 'weekly', reminderDays: 3, nextDate: '2026-11-20', anchorDay: 20 }),
        '2026-11-25',
        neverSent,
        '$',
      ),
    ).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-11-20',
        title: 'Streamly',
        body: 'renewed on 20 Nov (reminder missed while offline)',
      },
      { kind: 'roll', nextDate: '2026-11-27' },
      {
        kind: 'notify',
        dueDate: '2026-11-27',
        title: 'Streamly',
        body: 'renews in 2 days (27 Nov) — $15.99',
      },
    ]);
  });

  it('not_auto_expires', () => {
    expect(
      planActions(sub({ autoRenews: false }), '2026-12-11', neverSent, '$'),
    ).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-12-10',
        title: 'Streamly',
        body: 'expired on 10 Dec (reminder missed while offline)',
      },
      { kind: 'expire' },
    ]);
  });

  it('cancelled_upcoming', () => {
    expect(
      planActions(sub({ status: 'cancelled' }), '2026-12-08', neverSent, '$'),
    ).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-12-10',
        title: 'Streamly',
        body: 'access ends on 10 Dec',
      },
    ]);
  });

  it('cancelled_past', () => {
    expect(
      planActions(
        sub({ status: 'cancelled' }),
        '2026-12-11',
        sentSet('2026-12-10'),
        '$',
      ),
    ).toEqual([{ kind: 'expire' }]);
  });

  it('expired_noop', () => {
    expect(
      planActions(sub({ status: 'expired' }), '2026-12-11', neverSent, '$'),
    ).toEqual([]);
  });

  it('not_auto_upcoming', () => {
    expect(
      planActions(sub({ autoRenews: false }), '2026-12-09', neverSent, '$'),
    ).toEqual([
      {
        kind: 'notify',
        dueDate: '2026-12-10',
        title: 'Streamly',
        body: 'expires tomorrow (10 Dec) — $15.99',
      },
    ]);
  });
});

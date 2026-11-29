import { describe, expect, it } from 'vitest';

import type { Subscription } from '../../src/domain/types.js';
import { summarize } from '../../src/web/summary.js';

const TODAY = '2026-12-01';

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
    category: 'Streaming',
    notes: null,
    status: 'active',
    resumeDate: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('summarize', () => {
  it('totals only active subscriptions at their monthly equivalent', () => {
    const summary = summarize(
      [
        sub({ id: 1, name: 'Streamly', priceCents: 1599, cycle: 'monthly' }),
        sub({
          id: 2,
          name: 'Cloudbox',
          priceCents: 12000,
          cycle: 'yearly',
          category: 'Software',
        }),
        sub({
          id: 3,
          name: 'Newsly',
          priceCents: 999,
          cycle: 'monthly',
          status: 'cancelled',
        }),
      ],
      TODAY,
    );

    expect(summary.monthlyTotalCents).toBe(2599);
  });

  it('maps a null category to Uncategorised and sorts categories by monthly spend', () => {
    const summary = summarize(
      [
        sub({
          id: 1,
          name: 'Streamly',
          priceCents: 1599,
          category: 'Streaming',
        }),
        sub({
          id: 2,
          name: 'Newsly',
          priceCents: 500,
          category: null,
        }),
      ],
      TODAY,
    );

    expect(summary.byCategory).toEqual([
      { category: 'Streaming', monthlyCents: 1599 },
      { category: 'Uncategorised', monthlyCents: 500 },
    ]);
  });

  it('treats 30 days out as upcoming but 31 days out as not', () => {
    const summary = summarize(
      [
        sub({ id: 1, name: 'Near', nextDate: '2026-12-31' }),
        sub({ id: 2, name: 'Far', nextDate: '2027-01-01' }),
      ],
      TODAY,
    );

    expect(summary.upcoming.map((s) => s.name)).toEqual(['Near']);
  });

  it('includes cancelled subscriptions inside the window but not expired or past ones', () => {
    const summary = summarize(
      [
        sub({
          id: 1,
          name: 'Cancelled',
          status: 'cancelled',
          nextDate: '2026-12-06',
        }),
        sub({
          id: 2,
          name: 'Expired',
          status: 'expired',
          nextDate: '2026-12-06',
        }),
        sub({ id: 3, name: 'Past', nextDate: '2026-11-30' }),
      ],
      TODAY,
    );

    expect(summary.upcoming.map((s) => s.name)).toEqual(['Cancelled']);
  });

  it('orders upcoming subscriptions by next date then name', () => {
    const summary = summarize(
      [
        sub({ id: 1, name: 'Later', nextDate: '2026-12-20' }),
        sub({ id: 2, name: 'Sooner B', nextDate: '2026-12-05' }),
        sub({ id: 3, name: 'Sooner A', nextDate: '2026-12-05' }),
      ],
      TODAY,
    );

    expect(summary.upcoming.map((s) => s.name)).toEqual([
      'Sooner A',
      'Sooner B',
      'Later',
    ]);
  });

  it('counts trial in monthly totals and by category but not paused', () => {
    const summary = summarize(
      [
        sub({
          id: 1,
          name: 'Active',
          priceCents: 1599,
          category: 'Streaming',
        }),
        sub({
          id: 2,
          name: 'Trial',
          priceCents: 1298,
          category: 'Streaming',
          status: 'trial',
        }),
        sub({
          id: 3,
          name: 'Paused',
          priceCents: 3597,
          category: 'Streaming',
          status: 'paused',
          resumeDate: '2027-01-12',
        }),
      ],
      TODAY,
    );

    expect(summary.monthlyTotalCents).toBe(2897);
    expect(summary.byCategory).toEqual([
      { category: 'Streaming', monthlyCents: 2897 },
    ]);
  });
});

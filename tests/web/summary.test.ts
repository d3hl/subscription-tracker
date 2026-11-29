import { describe, expect, it } from 'vitest';

import type { Subscription } from '../../src/domain/types.js';
import { categoryColour, summarize } from '../../src/web/summary.js';

const TODAY = '2026-12-01';
const MOCKUP_TODAY = '2026-11-29';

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

function mockupRows(): Subscription[] {
  return [
    sub({
      id: 1,
      name: 'Netflix',
      priceCents: 1998,
      category: 'Streaming',
      nextDate: '2026-12-01',
      reminderDays: 7,
    }),
    sub({
      id: 2,
      name: 'Spotify',
      priceCents: 998,
      category: 'Music',
      nextDate: '2026-12-03',
      reminderDays: 7,
    }),
    sub({
      id: 3,
      name: 'iCloud+',
      priceCents: 598,
      category: 'Cloud',
      nextDate: '2026-12-05',
      reminderDays: 7,
    }),
    sub({
      id: 4,
      name: 'Headspace',
      priceCents: 1598,
      category: 'Wellness',
      nextDate: '2026-12-08',
      reminderDays: 7,
      status: 'trial',
    }),
    sub({
      id: 6,
      name: 'The Straits Times',
      priceCents: 1198,
      category: 'News',
      nextDate: '2026-12-15',
      reminderDays: 7,
    }),
    sub({
      id: 7,
      name: 'Disney+',
      priceCents: 13998,
      cycle: 'yearly',
      category: 'Streaming',
      nextDate: '2026-12-20',
      reminderDays: 7,
    }),
    sub({
      id: 8,
      name: 'Microsoft 365',
      priceCents: 13900,
      cycle: 'yearly',
      category: 'Productivity',
      nextDate: '2027-03-15',
      reminderDays: 7,
    }),
    sub({
      id: 9,
      name: 'Google One',
      priceCents: 3597,
      cycle: 'quarterly',
      category: 'Cloud',
      nextDate: '2026-10-20',
      reminderDays: 7,
      status: 'paused',
      resumeDate: '2027-01-12',
    }),
    sub({
      id: 5,
      name: 'YouTube Premium',
      priceCents: 1598,
      category: 'Streaming',
      nextDate: '2026-12-10',
      reminderDays: 7,
      autoRenews: false,
      status: 'cancelled',
    }),
  ];
}

describe('summarize', () => {
  it('fixture_rows: mockupRows are exactly the issue rows', () => {
    expect(
      mockupRows().map((row) => ({
        name: row.name,
        priceCents: row.priceCents,
        cycle: row.cycle,
        nextDate: row.nextDate,
        category: row.category,
        status: row.status,
        autoRenews: row.autoRenews,
        reminderDays: row.reminderDays,
        resumeDate: row.resumeDate,
      })),
    ).toEqual([
      {
        name: 'Netflix',
        priceCents: 1998,
        cycle: 'monthly',
        nextDate: '2026-12-01',
        category: 'Streaming',
        status: 'active',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'Spotify',
        priceCents: 998,
        cycle: 'monthly',
        nextDate: '2026-12-03',
        category: 'Music',
        status: 'active',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'iCloud+',
        priceCents: 598,
        cycle: 'monthly',
        nextDate: '2026-12-05',
        category: 'Cloud',
        status: 'active',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'Headspace',
        priceCents: 1598,
        cycle: 'monthly',
        nextDate: '2026-12-08',
        category: 'Wellness',
        status: 'trial',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'The Straits Times',
        priceCents: 1198,
        cycle: 'monthly',
        nextDate: '2026-12-15',
        category: 'News',
        status: 'active',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'Disney+',
        priceCents: 13998,
        cycle: 'yearly',
        nextDate: '2026-12-20',
        category: 'Streaming',
        status: 'active',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'Microsoft 365',
        priceCents: 13900,
        cycle: 'yearly',
        nextDate: '2027-03-15',
        category: 'Productivity',
        status: 'active',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: null,
      },
      {
        name: 'Google One',
        priceCents: 3597,
        cycle: 'quarterly',
        nextDate: '2026-10-20',
        category: 'Cloud',
        status: 'paused',
        autoRenews: true,
        reminderDays: 7,
        resumeDate: '2027-01-12',
      },
      {
        name: 'YouTube Premium',
        priceCents: 1598,
        cycle: 'monthly',
        nextDate: '2026-12-10',
        category: 'Streaming',
        status: 'cancelled',
        autoRenews: false,
        reminderDays: 7,
        resumeDate: null,
      },
    ]);
  });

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
    expect(summary.activeCount).toBe(2);
    expect(summary.trialCount).toBe(0);
  });

  it('maps a null category to Other and sorts categories by monthly spend', () => {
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

    expect(
      summary.byCategory.map((entry) => [
        entry.category,
        entry.monthlyCents,
        entry.colour,
      ]),
    ).toEqual([
      ['Streaming', 1599, 0],
      ['Other', 500, 4],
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

    expect(summary.upcoming.map((entry) => entry.sub.name)).toEqual(['Near']);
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

    expect(summary.upcoming.map((entry) => entry.sub.name)).toEqual([
      'Cancelled',
    ]);
    expect(summary.upcoming[0]?.kind).toBe('access-ends');
    expect(summary.upcoming[0]?.bills).toBe(false);
  });

  it('orders upcoming subscriptions by date then name', () => {
    const summary = summarize(
      [
        sub({ id: 1, name: 'Later', nextDate: '2026-12-20' }),
        sub({ id: 2, name: 'Sooner B', nextDate: '2026-12-05' }),
        sub({ id: 3, name: 'Sooner A', nextDate: '2026-12-05' }),
      ],
      TODAY,
    );

    expect(summary.upcoming.map((entry) => entry.sub.name)).toEqual([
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
      {
        category: 'Streaming',
        monthlyCents: 2897,
        yearlyCents: 34764,
        colour: 0,
        percent: 100,
      },
    ]);
  });

  it('mockup_rows: the dashboard mock-up arithmetic and shapes', () => {
    const summary = summarize(mockupRows(), MOCKUP_TODAY);

    expect(summary.monthlyTotalCents).toBe(8715);
    expect(summary.yearlyTotalCents).toBe(104578);
    expect(summary.activeCount).toBe(7);
    expect(summary.trialCount).toBe(1);
    expect(summary.due7).toEqual({ totalCents: 3594, count: 3 });
    expect(summary.stopped).toEqual({
      monthlyCents: 2797,
      yearlyCents: 33564,
      pausedCount: 1,
      cancelledCount: 1,
    });
    expect(
      summary.byCategory.map((entry) => [
        entry.category,
        entry.percent,
        entry.colour,
      ]),
    ).toEqual([
      ['Streaming', 36, 0],
      ['Wellness', 18, 1],
      ['News', 14, 2],
      ['Productivity', 13, 3],
      ['Other', 18, 4],
    ]);
    expect(summary.upcoming.map((entry) => entry.sub.name)).toEqual([
      'Netflix',
      'Spotify',
      'iCloud+',
      'Headspace',
      'YouTube Premium',
      'The Straits Times',
      'Disney+',
    ]);

    const headspace = summary.upcoming.find(
      (entry) => entry.sub.name === 'Headspace',
    );
    expect(headspace?.kind).toBe('trial-ends');
    expect(headspace?.bills).toBe(true);
    expect(headspace?.date).toBe('2026-12-08');

    const youtube = summary.upcoming.find(
      (entry) => entry.sub.name === 'YouTube Premium',
    );
    expect(youtube?.kind).toBe('access-ends');
    expect(youtube?.bills).toBe(false);

    const netflix = summary.upcoming.find(
      (entry) => entry.sub.name === 'Netflix',
    );
    expect(netflix?.kind).toBe('renews');
    expect(netflix?.bills).toBe(true);

    expect(categoryColour(summary, 'Music')).toBe(4);
    expect(categoryColour(summary, null)).toBe(4);
    expect(categoryColour(summary, 'News')).toBe(2);
  });

  it('trial_no_renew: a non-renewing trial ending in 3 days is upcoming and bills nothing', () => {
    const summary = summarize(
      [
        sub({
          id: 1,
          name: 'Duolingo',
          priceCents: 1298,
          status: 'trial',
          autoRenews: false,
          nextDate: '2026-12-02',
          category: 'Learning',
        }),
      ],
      MOCKUP_TODAY,
    );

    expect(summary.upcoming).toHaveLength(1);
    expect(summary.upcoming[0]?.kind).toBe('trial-ends');
    expect(summary.upcoming[0]?.bills).toBe(false);
    expect(summary.due7).toEqual({ totalCents: 0, count: 0 });
  });

  it('six_categories: six categories become five entries with Other last', () => {
    const categories = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'];
    const prices = [6000, 5000, 4000, 3000, 2000, 1000];
    const summary = summarize(
      categories.map((category, index) =>
        sub({
          id: index + 1,
          name: category,
          category,
          priceCents: prices[index] ?? 0,
        }),
      ),
      TODAY,
    );

    expect(summary.byCategory).toHaveLength(5);
    expect(summary.byCategory.map((entry) => entry.category)).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
      'Delta',
      'Other',
    ]);
    expect(summary.byCategory.map((entry) => entry.colour)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(summary.byCategory[4]).toEqual({
      category: 'Other',
      monthlyCents: 3000,
      yearlyCents: 36000,
      percent: 14,
      colour: 4,
    });
  });

  it('resumes_entry: paused rows are upcoming at the resume date and bill only when they renew', () => {
    const renewing = summarize(
      [
        sub({
          id: 1,
          name: 'Google One',
          status: 'paused',
          nextDate: '2026-10-05',
          anchorDay: 5,
          resumeDate: '2026-12-05',
          priceCents: 3597,
          cycle: 'monthly',
        }),
      ],
      MOCKUP_TODAY,
    );
    expect(renewing.upcoming).toHaveLength(1);
    expect(renewing.upcoming[0]?.kind).toBe('resumes');
    expect(renewing.upcoming[0]?.date).toBe('2026-12-05');
    expect(renewing.upcoming[0]?.bills).toBe(true);
    expect(renewing.due7).toEqual({ totalCents: 3597, count: 1 });

    const notRenewing = summarize(
      [
        sub({
          id: 2,
          name: 'Google One',
          status: 'paused',
          nextDate: '2026-10-05',
          resumeDate: '2026-12-12',
          priceCents: 3597,
          cycle: 'quarterly',
        }),
      ],
      MOCKUP_TODAY,
    );
    expect(notRenewing.upcoming).toHaveLength(1);
    expect(notRenewing.upcoming[0]?.kind).toBe('resumes');
    expect(notRenewing.upcoming[0]?.date).toBe('2026-12-12');
    expect(notRenewing.upcoming[0]?.bills).toBe(false);
    expect(notRenewing.due7).toEqual({ totalCents: 0, count: 0 });
  });
});

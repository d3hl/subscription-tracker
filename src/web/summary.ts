import { addDays } from '../domain/dates.js';
import { monthlyCents, yearlyCents } from '../domain/money.js';
import { resumedNextDate } from '../domain/plan.js';
import type { Subscription } from '../domain/types.js';

export type UpcomingKind =
  | 'renews'
  | 'trial-ends'
  | 'access-ends'
  | 'resumes';

export interface Summary {
  monthlyTotalCents: number;
  yearlyTotalCents: number;
  activeCount: number;
  trialCount: number;
  due7: { totalCents: number; count: number };
  stopped: {
    monthlyCents: number;
    yearlyCents: number;
    pausedCount: number;
    cancelledCount: number;
  };
  byCategory: {
    category: string;
    colour: 0 | 1 | 2 | 3 | 4;
    monthlyCents: number;
    yearlyCents: number;
    percent: number;
  }[];
  upcoming: {
    sub: Subscription;
    date: string;
    kind: UpcomingKind;
    bills: boolean;
  }[];
}

interface CategoryTotal {
  category: string;
  monthlyCents: number;
  yearlyCents: number;
}

interface UpcomingEntry {
  sub: Subscription;
  date: string;
  kind: UpcomingKind;
  bills: boolean;
}

const UPCOMING_DAYS = 30;
const DUE_DAYS = 7;
const OTHER = 'Other';

function percentOf(part: number, total: number): number {
  if (total === 0) {
    return 0;
  }
  return Math.round((part / total) * 100);
}

function upcomingEntry(sub: Subscription): UpcomingEntry | null {
  switch (sub.status) {
    case 'active':
      return {
        sub,
        date: sub.nextDate,
        kind: sub.autoRenews ? 'renews' : 'access-ends',
        bills: sub.autoRenews,
      };
    case 'trial':
      return {
        sub,
        date: sub.nextDate,
        kind: 'trial-ends',
        bills: sub.autoRenews,
      };
    case 'cancelled':
      return {
        sub,
        date: sub.nextDate,
        kind: 'access-ends',
        bills: false,
      };
    case 'paused':
      if (sub.resumeDate === null) {
        return null;
      }
      return {
        sub,
        date: sub.resumeDate,
        kind: 'resumes',
        bills: resumedNextDate(sub, sub.resumeDate) === sub.resumeDate,
      };
    case 'expired':
      return null;
  }
}

export function summarize(subs: Subscription[], today: string): Summary {
  const active = subs.filter(
    (sub) => sub.status === 'active' || sub.status === 'trial',
  );

  let activeMonthly = 0;
  let activeYearly = 0;
  for (const sub of active) {
    activeMonthly += monthlyCents(sub.priceCents, sub.cycle);
    activeYearly += yearlyCents(sub.priceCents, sub.cycle);
  }
  const monthlyTotalCents = Math.round(activeMonthly);

  const totals = new Map<string, { monthly: number; yearly: number }>();
  for (const sub of active) {
    const category = sub.category ?? OTHER;
    const current = totals.get(category) ?? { monthly: 0, yearly: 0 };
    current.monthly += monthlyCents(sub.priceCents, sub.cycle);
    current.yearly += yearlyCents(sub.priceCents, sub.cycle);
    totals.set(category, current);
  }

  const sorted: CategoryTotal[] = [...totals.entries()]
    .map(([category, total]) => ({
      category,
      monthlyCents: total.monthly,
      yearlyCents: total.yearly,
    }))
    .sort(
      (a, b) =>
        b.monthlyCents - a.monthlyCents ||
        a.category.localeCompare(b.category),
    );

  const top = sorted.filter((entry) => entry.category !== OTHER).slice(0, 4);
  const leftover = sorted.filter((entry) => !top.includes(entry));

  const byCategory: Summary['byCategory'] = top.map((entry, index) => ({
    category: entry.category,
    colour: index as 0 | 1 | 2 | 3,
    monthlyCents: Math.round(entry.monthlyCents),
    yearlyCents: entry.yearlyCents,
    percent: percentOf(entry.monthlyCents, activeMonthly),
  }));

  if (leftover.length > 0) {
    const monthly = leftover.reduce(
      (total, entry) => total + entry.monthlyCents,
      0,
    );
    const yearly = leftover.reduce(
      (total, entry) => total + entry.yearlyCents,
      0,
    );
    byCategory.push({
      category: OTHER,
      colour: 4,
      monthlyCents: Math.round(monthly),
      yearlyCents: yearly,
      percent: percentOf(monthly, activeMonthly),
    });
  }

  const stoppedSubs = subs.filter(
    (sub) => sub.status === 'paused' || sub.status === 'cancelled',
  );
  let stoppedMonthly = 0;
  let stoppedYearly = 0;
  for (const sub of stoppedSubs) {
    stoppedMonthly += monthlyCents(sub.priceCents, sub.cycle);
    stoppedYearly += yearlyCents(sub.priceCents, sub.cycle);
  }

  const horizon = addDays(today, UPCOMING_DAYS);
  const upcoming = subs
    .map(upcomingEntry)
    .filter(
      (entry): entry is UpcomingEntry =>
        entry !== null && entry.date >= today && entry.date <= horizon,
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name),
    );

  const dueLimit = addDays(today, DUE_DAYS);
  let dueTotal = 0;
  let dueCount = 0;
  for (const entry of upcoming) {
    if (entry.bills && entry.date <= dueLimit) {
      dueTotal += entry.sub.priceCents;
      dueCount += 1;
    }
  }

  return {
    monthlyTotalCents,
    yearlyTotalCents: activeYearly,
    activeCount: active.length,
    trialCount: active.filter((sub) => sub.status === 'trial').length,
    due7: { totalCents: dueTotal, count: dueCount },
    stopped: {
      monthlyCents: Math.round(stoppedMonthly),
      yearlyCents: stoppedYearly,
      pausedCount: stoppedSubs.filter((sub) => sub.status === 'paused').length,
      cancelledCount: stoppedSubs.filter((sub) => sub.status === 'cancelled')
        .length,
    },
    byCategory,
    upcoming,
  };
}

export function categoryColour(
  summary: Summary,
  category: string | null,
): 0 | 1 | 2 | 3 | 4 {
  if (category === null) {
    return 4;
  }
  return (
    summary.byCategory.find((entry) => entry.category === category)?.colour ??
    4
  );
}

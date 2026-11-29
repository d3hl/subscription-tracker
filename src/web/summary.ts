import { addDays } from '../domain/dates.js';
import { monthlyCents } from '../domain/money.js';
import type { Subscription } from '../domain/types.js';

export interface Summary {
  monthlyTotalCents: number;
  byCategory: { category: string; monthlyCents: number }[];
  upcoming: Subscription[];
}

const UPCOMING_DAYS = 30;
const UNCATEGORISED = 'Uncategorised';

export function summarize(subs: Subscription[], today: string): Summary {
  const active = subs.filter(
    (sub) => sub.status === 'active' || sub.status === 'trial',
  );

  const monthlyTotalCents = active.reduce(
    (total, sub) => total + monthlyCents(sub.priceCents, sub.cycle),
    0,
  );

  const categoryTotals = new Map<string, number>();
  for (const sub of active) {
    const category = sub.category ?? UNCATEGORISED;
    categoryTotals.set(
      category,
      (categoryTotals.get(category) ?? 0) +
        monthlyCents(sub.priceCents, sub.cycle),
    );
  }

  const byCategory = [...categoryTotals.entries()]
    .map(([category, cents]) => ({ category, monthlyCents: cents }))
    .sort(
      (a, b) =>
        b.monthlyCents - a.monthlyCents ||
        a.category.localeCompare(b.category),
    );

  const horizon = addDays(today, UPCOMING_DAYS);
  const upcoming = subs
    .filter(
      (sub) =>
        (sub.status === 'active' || sub.status === 'cancelled') &&
        sub.nextDate >= today &&
        sub.nextDate <= horizon,
    )
    .sort(
      (a, b) =>
        a.nextDate.localeCompare(b.nextDate) ||
        a.name.localeCompare(b.name),
    );

  return { monthlyTotalCents, byCategory, upcoming };
}

import type { Subscription } from './types.js';
import { advance, daysBetween, formatShort } from './dates.js';
import { formatMoney } from './money.js';

export type Action =
  | { kind: 'notify'; dueDate: string; title: string; body: string }
  | { kind: 'roll'; nextDate: string }
  | { kind: 'expire' };

type Timing = 'upcoming' | 'late';

function relativeDay(n: number): string {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  return `in ${n} days`;
}

function bodyFor(
  sub: Subscription,
  timing: Timing,
  date: string,
  days: number,
  currencySymbol: string,
): string {
  const d = formatShort(date);
  const p = formatMoney(sub.priceCents, currencySymbol);

  if (sub.status === 'cancelled') {
    return timing === 'upcoming'
      ? `access ends on ${d}`
      : `access ended on ${d} (reminder missed while offline)`;
  }

  if (sub.autoRenews) {
    return timing === 'upcoming'
      ? `renews ${relativeDay(days)} (${d}) — ${p}`
      : `renewed on ${d} (reminder missed while offline)`;
  }

  return timing === 'upcoming'
    ? `expires ${relativeDay(days)} (${d}) — ${p}`
    : `expired on ${d} (reminder missed while offline)`;
}

function notify(
  sub: Subscription,
  dueDate: string,
  timing: Timing,
  days: number,
  currencySymbol: string,
): Action {
  return {
    kind: 'notify',
    dueDate,
    title: sub.name,
    body: bodyFor(sub, timing, dueDate, days, currencySymbol),
  };
}

export function planActions(
  sub: Subscription,
  today: string,
  alreadySent: (dueDate: string) => boolean,
  currencySymbol: string,
): Action[] {
  if (sub.status === 'expired') {
    return [];
  }

  const { nextDate } = sub;

  if (today <= nextDate) {
    const days = daysBetween(today, nextDate);
    if (days <= sub.reminderDays && !alreadySent(nextDate)) {
      return [notify(sub, nextDate, 'upcoming', days, currencySymbol)];
    }
    return [];
  }

  if (sub.status === 'active' && sub.autoRenews) {
    let k = 1;
    while (advance(nextDate, sub.cycle, k, sub.anchorDay) < today) {
      k += 1;
    }

    const missed =
      k - 1 === 0
        ? nextDate
        : advance(nextDate, sub.cycle, k - 1, sub.anchorDay);
    const actions: Action[] = [];
    if (!alreadySent(missed)) {
      actions.push(
        notify(sub, missed, 'late', daysBetween(today, missed), currencySymbol),
      );
    }

    const newDate = advance(nextDate, sub.cycle, k, sub.anchorDay);
    actions.push({ kind: 'roll', nextDate: newDate });

    const days = daysBetween(today, newDate);
    if (days <= sub.reminderDays && !alreadySent(newDate)) {
      actions.push(
        notify(sub, newDate, 'upcoming', days, currencySymbol),
      );
    }

    return actions;
  }

  const actions: Action[] = [];
  if (!alreadySent(nextDate)) {
    actions.push(
      notify(
        sub,
        nextDate,
        'late',
        daysBetween(today, nextDate),
        currencySymbol,
      ),
    );
  }
  actions.push({ kind: 'expire' });
  return actions;
}

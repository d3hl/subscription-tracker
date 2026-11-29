import type { Subscription } from './types.js';
import { advance, daysBetween, formatShort } from './dates.js';
import { formatMoney } from './money.js';
import { CYCLE_SUFFIX } from './types.js';

export type Action =
  | { kind: 'notify'; dueDate: string; title: string; body: string }
  | { kind: 'roll'; nextDate: string }
  | { kind: 'expire' }
  | { kind: 'activate'; nextDate: string };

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

function trialBody(
  sub: Subscription,
  timing: Timing,
  date: string,
  days: number,
  currencySymbol: string,
): string {
  const d = formatShort(date);
  if (timing === 'late') {
    return `trial ended on ${d} (reminder missed while offline)`;
  }

  if (!sub.autoRenews) {
    return `trial ends ${relativeDay(days)} (${d}), no charge after`;
  }

  const p = formatMoney(sub.priceCents, currencySymbol);
  return `trial ends ${relativeDay(days)} (${d}), then ${p}/${CYCLE_SUFFIX[sub.cycle]}`;
}

function pausedResumeBody(
  sub: Subscription,
  combined: boolean,
  timing: Timing,
  date: string,
  days: number,
  currencySymbol: string,
): string {
  const d = formatShort(date);
  if (timing === 'late') {
    return `resumed on ${d} (reminder missed while offline)`;
  }

  const p = formatMoney(sub.priceCents, currencySymbol);
  return `${combined ? 'resumes and renews' : 'resumes'} ${relativeDay(days)} (${d}) — ${p}`;
}

function notification(sub: Subscription, dueDate: string, body: string): Action {
  return {
    kind: 'notify',
    dueDate,
    title: sub.name,
    body,
  };
}

function notify(
  sub: Subscription,
  dueDate: string,
  timing: Timing,
  days: number,
  currencySymbol: string,
): Action {
  return notification(
    sub,
    dueDate,
    bodyFor(sub, timing, dueDate, days, currencySymbol),
  );
}

export function resumedNextDate(
  sub: Subscription,
  from: string,
): string | null {
  if (!sub.autoRenews) {
    return sub.nextDate >= from ? sub.nextDate : null;
  }

  let k = 0;
  while (advance(sub.nextDate, sub.cycle, k, sub.anchorDay) < from) {
    k += 1;
  }
  return advance(sub.nextDate, sub.cycle, k, sub.anchorDay);
}

function planTrial(
  sub: Subscription,
  today: string,
  alreadySent: (dueDate: string) => boolean,
  currencySymbol: string,
): Action[] {
  const { nextDate } = sub;

  if (today <= nextDate) {
    const days = daysBetween(today, nextDate);
    if (days <= sub.reminderDays && !alreadySent(nextDate)) {
      return [
        notification(
          sub,
          nextDate,
          trialBody(sub, 'upcoming', nextDate, days, currencySymbol),
        ),
      ];
    }
    return [];
  }

  if (!sub.autoRenews) {
    const actions: Action[] = [];
    if (!alreadySent(nextDate)) {
      actions.push(
        notification(
          sub,
          nextDate,
          trialBody(
            sub,
            'late',
            nextDate,
            daysBetween(today, nextDate),
            currencySymbol,
          ),
        ),
      );
    }
    actions.push({ kind: 'expire' });
    return actions;
  }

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
    const body =
      k === 1
        ? trialBody(
            sub,
            'late',
            missed,
            daysBetween(today, missed),
            currencySymbol,
          )
        : `renewed on ${formatShort(missed)} (reminder missed while offline)`;
    actions.push(notification(sub, missed, body));
  }

  const newDate = advance(nextDate, sub.cycle, k, sub.anchorDay);
  actions.push({ kind: 'activate', nextDate: newDate });

  const days = daysBetween(today, newDate);
  if (days <= sub.reminderDays && !alreadySent(newDate)) {
    actions.push(
      notification(
        sub,
        newDate,
        bodyFor({ ...sub, status: 'active' }, 'upcoming', newDate, days, currencySymbol),
      ),
    );
  }

  return actions;
}

function planPaused(
  sub: Subscription,
  today: string,
  alreadySent: (dueDate: string) => boolean,
  currencySymbol: string,
): Action[] {
  const resumeDate = sub.resumeDate;
  if (resumeDate === null) {
    return [];
  }

  const combined = resumedNextDate(sub, resumeDate) === resumeDate;

  if (today < resumeDate) {
    const days = daysBetween(today, resumeDate);
    if (days <= sub.reminderDays && !alreadySent(resumeDate)) {
      return [
        notification(
          sub,
          resumeDate,
          pausedResumeBody(
            sub,
            combined,
            'upcoming',
            resumeDate,
            days,
            currencySymbol,
          ),
        ),
      ];
    }
    return [];
  }

  const actions: Action[] = [];
  if (!alreadySent(resumeDate)) {
    const sameDay = today === resumeDate;
    actions.push(
      notification(
        sub,
        resumeDate,
        sameDay
          ? pausedResumeBody(
              sub,
              combined,
              'upcoming',
              resumeDate,
              0,
              currencySymbol,
            )
          : pausedResumeBody(
              sub,
              combined,
              'late',
              resumeDate,
              daysBetween(today, resumeDate),
              currencySymbol,
            ),
      ),
    );
  }

  const nextDate = resumedNextDate(sub, resumeDate);
  if (nextDate === null) {
    actions.push({ kind: 'expire' });
  } else {
    actions.push({ kind: 'activate', nextDate });
  }
  return actions;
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

  if (sub.status === 'paused') {
    return planPaused(sub, today, alreadySent, currencySymbol);
  }

  if (sub.status === 'trial') {
    return planTrial(sub, today, alreadySent, currencySymbol);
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

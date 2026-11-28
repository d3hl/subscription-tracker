import type { Cycle } from './types.js';

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const DAY_MS = 24 * 60 * 60 * 1000;

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parse(date: string): DateParts {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month: month - 1, day };
}

function toUtcDate(parts: DateParts): Date {
  return new Date(Date.UTC(parts.year, parts.month, parts.day));
}

function format(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

export function todayLocal(now: Date): string {
  return format(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(date: string, n: number): string {
  const parts = parse(date);
  const shifted = new Date(toUtcDate(parts).getTime() + n * DAY_MS);
  return format(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (toUtcDate(parse(to)).getTime() - toUtcDate(parse(from)).getTime()) /
      DAY_MS,
  );
}

export function advance(
  date: string,
  cycle: Cycle,
  k: number,
  anchorDay: number,
): string {
  if (cycle === 'weekly') {
    return addDays(date, 7 * k);
  }

  const monthsPerCycle = cycle === 'monthly' ? 1 : cycle === 'quarterly' ? 3 : 12;
  const parts = parse(date);
  const targetMonthIndex = parts.month + monthsPerCycle * k;
  const year = parts.year + Math.floor(targetMonthIndex / 12);
  const month = ((targetMonthIndex % 12) + 12) % 12;
  const day = Math.min(anchorDay, daysInMonth(year, month));
  return format(year, month, day);
}

export function formatShort(date: string): string {
  const parts = parse(date);
  return `${parts.day} ${MONTHS_SHORT[parts.month]}`;
}

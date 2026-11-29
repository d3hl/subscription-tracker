import type { SubscriptionInput } from '../db/repo.js';
import type { Cycle, Settings, Status } from './types.js';
import { CYCLES, STATUSES } from './types.js';

const PRICE_PATTERN = /^(\d+)(?:[.,](\d{1,2}))?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type FormResult =
  | { ok: true; value: SubscriptionInput }
  | { ok: false; errors: Record<string, string> };

export function parsePriceCents(raw: string): number | null {
  const match = PRICE_PATTERN.exec(raw.trim());
  if (!match) {
    return null;
  }

  const whole = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const cents = whole * 100 + Number(fraction || '0');
  return cents > 0 ? cents : null;
}

function isRealDate(date: string): boolean {
  if (!DATE_PATTERN.test(date)) {
    return false;
  }
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function parseReminderDays(
  raw: string | undefined,
  fallback: number,
): { value: number; error?: string } {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '') {
    return { value: fallback };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { value: fallback, error: 'Enter reminder days between 0 and 365' };
  }
  const value = Number(trimmed);
  if (value < 0 || value > 365) {
    return { value: fallback, error: 'Enter reminder days between 0 and 365' };
  }
  return { value };
}

export function parseSubscriptionForm(
  form: Record<string, string>,
  defaults: Settings,
  today: string,
): FormResult {
  const errors: Record<string, string> = {};

  const name = (form.name ?? '').trim();
  if (name === '') {
    errors.name = 'Enter a name';
  }

  const priceCents = parsePriceCents(form.price ?? '');
  if (priceCents === null) {
    errors.price = 'Enter a price above 0, like 9.99';
  }

  const cycle = form.cycle ?? '';
  if (!(CYCLES as readonly string[]).includes(cycle)) {
    errors.cycle = 'Choose a billing cycle';
  }

  const nextDate = form.nextDate ?? '';
  if (!isRealDate(nextDate)) {
    errors.nextDate = 'Enter a real date as YYYY-MM-DD';
  }

  const reminder = parseReminderDays(
    form.reminderDays,
    defaults.defaultReminderDays,
  );
  if (reminder.error) {
    errors.reminderDays = reminder.error;
  }

  const statusInput = form.status;
  const status = statusInput === undefined ? undefined : statusInput.trim();
  if (status !== undefined && !(STATUSES as readonly string[]).includes(status)) {
    errors.status = 'Choose a valid status';
  }

  const resumeInput = (form.resumeDate ?? '').trim();
  let resumeDate: string | null = null;
  if (status === 'paused' && resumeInput !== '') {
    if (!isRealDate(resumeInput)) {
      errors.resumeDate = 'Enter a real date as YYYY-MM-DD';
    } else if (resumeInput < today) {
      errors.resumeDate = 'Pick today or a later date';
    } else {
      resumeDate = resumeInput;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const category = (form.category ?? '').trim();
  const notes = (form.notes ?? '').trim();

  const value: SubscriptionInput = {
    name,
    priceCents: priceCents as number,
    cycle: cycle as Cycle,
    nextDate,
    autoRenews: form.autoRenews === 'on',
    reminderDays: reminder.value,
    category: category === '' ? null : category,
    notes: notes === '' ? null : notes,
    resumeDate,
    ...(status === undefined ? {} : { status: status as Status }),
  };

  return { ok: true, value };
}

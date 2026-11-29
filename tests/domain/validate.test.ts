import { describe, expect, it } from 'vitest';

import type { Settings } from '../../src/domain/types.js';
import {
  parsePriceCents,
  parseSubscriptionForm,
} from '../../src/domain/validate.js';

const defaults: Settings = { currencySymbol: '$', defaultReminderDays: 3 };
const TODAY = '2026-12-01';

const baseForm: Record<string, string> = {
  name: 'Streamly',
  price: '15.99',
  cycle: 'monthly',
  nextDate: '2026-12-10',
};

function errorsFor(
  overrides: Record<string, string>,
): Record<string, string> {
  const result = parseSubscriptionForm({ ...baseForm, ...overrides }, defaults, TODAY);
  if (result.ok) {
    throw new Error('expected the form to be invalid');
  }
  return result.errors;
}

describe('parsePriceCents', () => {
  it('parses dot, comma, whole and padded prices as integer cents', () => {
    expect(parsePriceCents('15.99')).toBe(1599);
    expect(parsePriceCents('15,99')).toBe(1599);
    expect(parsePriceCents('15')).toBe(1500);
    expect(parsePriceCents(' 7.5 ')).toBe(750);
  });

  it('rejects zero, negatives, excess decimals, non-numbers and empty input', () => {
    expect(parsePriceCents('0')).toBeNull();
    expect(parsePriceCents('-1')).toBeNull();
    expect(parsePriceCents('15.999')).toBeNull();
    expect(parsePriceCents('abc')).toBeNull();
    expect(parsePriceCents('')).toBeNull();
  });
});

describe('parseSubscriptionForm', () => {
  it('accepts the base form and produces a SubscriptionInput without status', () => {
    const result = parseSubscriptionForm(baseForm, defaults, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        name: 'Streamly',
        priceCents: 1599,
        cycle: 'monthly',
        nextDate: '2026-12-10',
        autoRenews: false,
        reminderDays: 3,
        category: null,
        notes: null,
        resumeDate: null,
      });
    }
  });

  it('omits status from the value when it is not supplied', () => {
    const result = parseSubscriptionForm(baseForm, defaults, TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).not.toHaveProperty('status');
    }
  });

  it('accepts each valid supplied status and trims it', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['active', 'active'],
      ['trial', 'trial'],
      ['paused', 'paused'],
      ['cancelled', 'cancelled'],
      ['expired', 'expired'],
      [' cancelled ', 'cancelled'],
    ];
    for (const [input, expected] of cases) {
      const result = parseSubscriptionForm(
        { ...baseForm, status: input },
        defaults,
        TODAY,
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.status).toBe(expected);
      }
    }
  });

  it('rejects a supplied blank or unknown status', () => {
    for (const status of ['', '   ', 'frozen']) {
      const result = parseSubscriptionForm(
        { ...baseForm, status },
        defaults,
        TODAY,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toHaveProperty('status');
      }
    }
  });

  it('rejects a resume date before today', () => {
    const result = parseSubscriptionForm(
      { ...baseForm, status: 'paused', resumeDate: '2026-11-30' },
      defaults,
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.resumeDate).toBe('Pick today or a later date');
    }
  });

  it('accepts a resume date equal to today when paused', () => {
    const result = parseSubscriptionForm(
      { ...baseForm, status: 'paused', resumeDate: TODAY },
      defaults,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.resumeDate).toBe(TODAY);
    }
  });

  it('saves resumeDate as null for any status other than paused', () => {
    const result = parseSubscriptionForm(
      { ...baseForm, status: 'active', resumeDate: '2027-01-12' },
      defaults,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.resumeDate).toBeNull();
    }
  });

  it('saves an empty paused resume date as null', () => {
    const result = parseSubscriptionForm(
      { ...baseForm, status: 'paused', resumeDate: '   ' },
      defaults,
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.resumeDate).toBeNull();
    }
  });

  it('rejects an invalid paused resume date with the date wording', () => {
    const result = parseSubscriptionForm(
      { ...baseForm, status: 'paused', resumeDate: '2027-02-30' },
      defaults,
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.resumeDate).toBe('Enter a real date as YYYY-MM-DD');
    }
  });

  it('rejects an empty or blank name', () => {
    expect(errorsFor({ name: '' })).toHaveProperty('name');
    expect(errorsFor({ name: '   ' })).toHaveProperty('name');
  });

  it('rejects a bad price with the exact message', () => {
    expect(errorsFor({ price: 'abc' }).price).toBe(
      'Enter a price above 0, like 9.99',
    );
  });

  it('rejects an unknown cycle', () => {
    expect(errorsFor({ cycle: 'daily' })).toHaveProperty('cycle');
  });

  it('rejects an impossible calendar date', () => {
    expect(errorsFor({ nextDate: '2026-02-30' })).toHaveProperty('nextDate');
  });

  it('falls back to the default reminder days when absent or empty', () => {
    for (const form of [baseForm, { ...baseForm, reminderDays: '' }]) {
      const result = parseSubscriptionForm(form, defaults, TODAY);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.reminderDays).toBe(3);
      }
    }
  });

  it('accepts reminder days 0 and 365 but rejects 400', () => {
    const zero = parseSubscriptionForm(
      { ...baseForm, reminderDays: '0' },
      defaults,
      TODAY,
    );
    expect(zero.ok).toBe(true);
    if (zero.ok) {
      expect(zero.value.reminderDays).toBe(0);
    }

    const max = parseSubscriptionForm(
      { ...baseForm, reminderDays: '365' },
      defaults,
      TODAY,
    );
    expect(max.ok).toBe(true);
    if (max.ok) {
      expect(max.value.reminderDays).toBe(365);
    }

    expect(errorsFor({ reminderDays: '400' })).toHaveProperty('reminderDays');
  });

  it('treats the autoRenews checkbox as false when absent and true when "on"', () => {
    const off = parseSubscriptionForm(baseForm, defaults, TODAY);
    expect(off.ok).toBe(true);
    if (off.ok) {
      expect(off.value.autoRenews).toBe(false);
    }

    const on = parseSubscriptionForm(
      { ...baseForm, autoRenews: 'on' },
      defaults,
      TODAY,
    );
    expect(on.ok).toBe(true);
    if (on.ok) {
      expect(on.value.autoRenews).toBe(true);
    }
  });

  it('trims category and notes and turns empty ones into null', () => {
    const trimmed = parseSubscriptionForm(
      { ...baseForm, category: '  Streaming ', notes: '  shared plan  ' },
      defaults,
      TODAY,
    );
    expect(trimmed.ok).toBe(true);
    if (trimmed.ok) {
      expect(trimmed.value.category).toBe('Streaming');
      expect(trimmed.value.notes).toBe('shared plan');
    }

    const empty = parseSubscriptionForm(
      { ...baseForm, category: '', notes: '   ' },
      defaults,
      TODAY,
    );
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.value.category).toBeNull();
      expect(empty.value.notes).toBeNull();
    }
  });

  it('returns every bad field error at once', () => {
    const errors = errorsFor({
      name: '   ',
      price: 'abc',
      cycle: 'daily',
      nextDate: '2026-02-30',
      reminderDays: '400',
    });
    expect(Object.keys(errors).sort()).toEqual([
      'cycle',
      'name',
      'nextDate',
      'price',
      'reminderDays',
    ]);
  });
});

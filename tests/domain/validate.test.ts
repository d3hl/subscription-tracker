import { describe, expect, it } from 'vitest';

import type { Settings } from '../../src/domain/types.js';
import {
  parsePriceCents,
  parseSubscriptionForm,
} from '../../src/domain/validate.js';

const defaults: Settings = { currencySymbol: '$', defaultReminderDays: 3 };

const baseForm: Record<string, string> = {
  name: 'Streamly',
  price: '15.99',
  cycle: 'monthly',
  nextDate: '2026-12-10',
};

function errorsFor(
  overrides: Record<string, string>,
): Record<string, string> {
  const result = parseSubscriptionForm({ ...baseForm, ...overrides }, defaults);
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
    const result = parseSubscriptionForm(baseForm, defaults);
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
      });
    }
  });

  it('omits status from the value when it is not supplied', () => {
    const result = parseSubscriptionForm(baseForm, defaults);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).not.toHaveProperty('status');
    }
  });

  it('accepts each valid supplied status and trims it', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['active', 'active'],
      ['cancelled', 'cancelled'],
      ['expired', 'expired'],
      [' cancelled ', 'cancelled'],
    ];
    for (const [input, expected] of cases) {
      const result = parseSubscriptionForm(
        { ...baseForm, status: input },
        defaults,
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.status).toBe(expected);
      }
    }
  });

  it('rejects a supplied blank or unknown status', () => {
    for (const status of ['', '   ', 'paused']) {
      const result = parseSubscriptionForm(
        { ...baseForm, status },
        defaults,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toHaveProperty('status');
      }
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
      const result = parseSubscriptionForm(form, defaults);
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
    );
    expect(zero.ok).toBe(true);
    if (zero.ok) {
      expect(zero.value.reminderDays).toBe(0);
    }

    const max = parseSubscriptionForm(
      { ...baseForm, reminderDays: '365' },
      defaults,
    );
    expect(max.ok).toBe(true);
    if (max.ok) {
      expect(max.value.reminderDays).toBe(365);
    }

    expect(errorsFor({ reminderDays: '400' })).toHaveProperty('reminderDays');
  });

  it('treats the autoRenews checkbox as false when absent and true when "on"', () => {
    const off = parseSubscriptionForm(baseForm, defaults);
    expect(off.ok).toBe(true);
    if (off.ok) {
      expect(off.value.autoRenews).toBe(false);
    }

    const on = parseSubscriptionForm(
      { ...baseForm, autoRenews: 'on' },
      defaults,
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
    );
    expect(trimmed.ok).toBe(true);
    if (trimmed.ok) {
      expect(trimmed.value.category).toBe('Streaming');
      expect(trimmed.value.notes).toBe('shared plan');
    }

    const empty = parseSubscriptionForm(
      { ...baseForm, category: '', notes: '   ' },
      defaults,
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

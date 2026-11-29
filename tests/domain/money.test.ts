import { describe, expect, it } from 'vitest';
import {
  formatMoney,
  monthlyCents,
  yearlyCents,
} from '../../src/domain/money.js';

describe('money', () => {
  it('normalises non-monthly prices to a monthly figure', () => {
    expect(monthlyCents(1200, 'yearly')).toBe(100);
    expect(monthlyCents(300, 'quarterly')).toBe(100);
    expect(monthlyCents(1599, 'monthly')).toBe(1599);
  });

  it('yearly_cents: normalises prices to an exact yearly figure', () => {
    expect(yearlyCents(9999, 'yearly')).toBe(9999);
    expect(yearlyCents(1000, 'weekly')).toBe(52000);
    expect(yearlyCents(1000, 'monthly')).toBe(12000);
    expect(yearlyCents(1000, 'quarterly')).toBe(4000);
    for (const value of [
      yearlyCents(9999, 'yearly'),
      yearlyCents(1000, 'weekly'),
      yearlyCents(1000, 'monthly'),
      yearlyCents(1000, 'quarterly'),
    ]) {
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it('formats money rounded to the nearest cent', () => {
    expect(formatMoney(monthlyCents(1000, 'weekly'), '$')).toBe('$43.33');
    expect(formatMoney(1599, '€')).toBe('€15.99');
    expect(formatMoney(1500, '$')).toBe('$15.00');
  });
});

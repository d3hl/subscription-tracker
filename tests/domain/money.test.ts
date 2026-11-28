import { describe, expect, it } from 'vitest';
import { formatMoney, monthlyCents } from '../../src/domain/money.js';

describe('money', () => {
  it('normalises non-monthly prices to a monthly figure', () => {
    expect(monthlyCents(1200, 'yearly')).toBe(100);
    expect(monthlyCents(300, 'quarterly')).toBe(100);
    expect(monthlyCents(1599, 'monthly')).toBe(1599);
  });

  it('formats money rounded to the nearest cent', () => {
    expect(formatMoney(monthlyCents(1000, 'weekly'), '$')).toBe('$43.33');
    expect(formatMoney(1599, '€')).toBe('€15.99');
    expect(formatMoney(1500, '$')).toBe('$15.00');
  });
});

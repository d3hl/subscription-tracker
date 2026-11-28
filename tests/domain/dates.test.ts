process.env.TZ = 'Asia/Ho_Chi_Minh';

import { describe, expect, it } from 'vitest';
import {
  addDays,
  advance,
  daysBetween,
  formatShort,
  todayLocal,
} from '../../src/domain/dates.js';
import { CYCLES } from '../../src/domain/types.js';

describe('dates', () => {
  it('advances monthly with month-end clamping and anchor restoration', () => {
    expect(advance('2026-01-31', 'monthly', 1, 31)).toBe('2026-02-28');
    expect(advance('2026-01-31', 'monthly', 2, 31)).toBe('2026-03-31');
    expect(advance('2028-01-31', 'monthly', 1, 31)).toBe('2028-02-29');
  });

  it('advances yearly from a leap day', () => {
    expect(advance('2028-02-29', 'yearly', 1, 29)).toBe('2029-02-28');
  });

  it('advances weekly and quarterly', () => {
    expect(advance('2026-12-10', 'weekly', 2, 10)).toBe('2026-12-24');
    expect(advance('2026-11-30', 'quarterly', 1, 30)).toBe('2027-02-28');
  });

  it('counts days between dates', () => {
    expect(daysBetween('2026-12-07', '2026-12-10')).toBe(3);
  });

  it('adds days across a year boundary', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('formats a short date', () => {
    expect(formatShort('2026-12-10')).toBe('10 Dec');
  });

  it('uses the local calendar date, not the UTC date', () => {
    expect(todayLocal(new Date('2026-11-27T17:30:00Z'))).toBe('2026-11-28');
  });

  it('lists the supported cycles', () => {
    expect(CYCLES).toEqual(['weekly', 'monthly', 'quarterly', 'yearly']);
  });
});

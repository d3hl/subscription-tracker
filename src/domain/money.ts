import type { Cycle } from './types.js';

export function monthlyCents(priceCents: number, cycle: Cycle): number {
  switch (cycle) {
    case 'weekly':
      return (priceCents * 52) / 12;
    case 'monthly':
      return priceCents;
    case 'quarterly':
      return priceCents / 3;
    case 'yearly':
      return priceCents / 12;
  }
}

export function yearlyCents(priceCents: number, cycle: Cycle): number {
  switch (cycle) {
    case 'weekly':
      return priceCents * 52;
    case 'monthly':
      return priceCents * 12;
    case 'quarterly':
      return priceCents * 4;
    case 'yearly':
      return priceCents;
  }
}

export function formatMoney(cents: number, symbol: string): string {
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? '-' : '';
  const absolute = Math.abs(rounded);
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, '0');
  return `${sign}${symbol}${whole}.${fraction}`;
}

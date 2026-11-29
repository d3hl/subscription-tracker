export type Cycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type Status = 'active' | 'trial' | 'paused' | 'cancelled' | 'expired';

export const STATUSES: readonly Status[] = [
  'active',
  'trial',
  'paused',
  'cancelled',
  'expired',
];

export const CYCLES: readonly Cycle[] = [
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
];

export const CYCLE_SUFFIX: Record<Cycle, string> = {
  weekly: 'wk',
  monthly: 'mo',
  quarterly: 'qtr',
  yearly: 'yr',
};

export interface Subscription {
  id: number;
  name: string;
  priceCents: number;
  cycle: Cycle;
  nextDate: string;
  anchorDay: number;
  autoRenews: boolean;
  reminderDays: number;
  category: string | null;
  notes: string | null;
  status: Status;
  resumeDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  currencySymbol: string;
  defaultReminderDays: number;
}

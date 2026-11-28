export type Cycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type Status = 'active' | 'cancelled' | 'expired';

export const CYCLES: readonly Cycle[] = [
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
];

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
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  currencySymbol: string;
  defaultReminderDays: number;
}

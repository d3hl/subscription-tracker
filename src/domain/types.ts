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
  emailSender: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EmailStatus = 'received' | 'read' | 'failed';

export type FindingKind = 'price_change' | 'new_subscription';

export type FindingState = 'open' | 'accepted' | 'dismissed';

export interface ImportedEmail {
  id: number;
  messageId: string;
  sender: string | null;
  senderDomain: string | null;
  subject: string;
  receivedAt: string;
  status: EmailStatus;
  attempts: number;
  text: string | null;
  extractionJson: string | null;
  error: string | null;
}

export interface Finding {
  id: number;
  emailId: number;
  previousEmailId: number | null;
  subscriptionId: number | null;
  targetKey: string;
  kind: FindingKind;
  service: string;
  amountCents: number | null;
  currency: string | null;
  cycle: Cycle | null;
  effectiveDate: string | null;
  lowConfidence: boolean;
  cycleDiffers: boolean;
  currencyDiffers: boolean;
  state: FindingState;
  notifiedAt: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface Settings {
  currencySymbol: string;
  defaultReminderDays: number;
}

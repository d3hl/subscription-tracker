import type { Finding, Subscription } from '../domain/types.js';
import type { Extraction } from './extract.js';

export type FindingDraft = Omit<
  Finding,
  | 'id'
  | 'emailId'
  | 'previousEmailId'
  | 'state'
  | 'notifiedAt'
  | 'decidedAt'
  | 'createdAt'
>;

export type MatchResult =
  | { kind: 'none' }
  | { kind: 'unreadable' }
  | { kind: 'finding'; draft: FindingDraft };

const CURRENCY_SYMBOLS: Record<string, string> = {
  '€': 'EUR',
  $: 'USD',
  'US$': 'USD',
  '£': 'GBP',
  '¥': 'JPY',
  'S$': 'SGD',
  'A$': 'AUD',
  'C$': 'CAD',
  '₹': 'INR',
};

const CURRENCY_CODE_PATTERN = /^[A-Za-z]{3}$/;

const IGNORED_SENDER_DOMAINS: readonly string[] = [
  'stripe.com',
  'paypal.com',
  'apple.com',
  'google.com',
  'paddle.com',
];

export function currencyCodeFor(symbol: string): string | null {
  const trimmed = symbol.trim();
  if (Object.prototype.hasOwnProperty.call(CURRENCY_SYMBOLS, trimmed)) {
    return CURRENCY_SYMBOLS[trimmed];
  }
  if (CURRENCY_CODE_PATTERN.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return null;
}

function isIgnoredSender(domain: string): boolean {
  const lower = domain.toLowerCase();
  return IGNORED_SENDER_DOMAINS.some(
    (base) => lower === base || lower.endsWith(`.${base}`),
  );
}

function isSharedSender(sender: string, subs: Subscription[]): boolean {
  let matches = 0;
  for (const subscription of subs) {
    if (
      subscription.emailSender !== null &&
      subscription.emailSender.toLowerCase() === sender
    ) {
      matches += 1;
      if (matches >= 2) {
        return true;
      }
    }
  }
  return false;
}

function findSubscription(
  service: string,
  sender: string | null,
  senderCounts: boolean,
  subs: Subscription[],
): Subscription | undefined {
  if (senderCounts && sender !== null) {
    const bySender = subs.find(
      (subscription) =>
        subscription.emailSender !== null &&
        subscription.emailSender.toLowerCase() === sender,
    );
    if (bySender !== undefined) {
      return bySender;
    }
  }

  const serviceKey = service.trim().toLowerCase();
  const byName = subs.filter(
    (subscription) =>
      subscription.name.trim().toLowerCase() === serviceKey,
  );
  if (byName.length === 0) {
    return undefined;
  }

  const openStatuses = byName.filter(
    (subscription) =>
      subscription.status === 'active' ||
      subscription.status === 'trial' ||
      subscription.status === 'paused',
  );
  const candidates = openStatuses.length > 0 ? openStatuses : byName;
  return candidates.reduce((lowest, subscription) =>
    subscription.id < lowest.id ? subscription : lowest,
  );
}

function currencyDiffers(
  currency: string | null,
  currencySymbol: string,
): boolean {
  if (currency === null) {
    return false;
  }
  const configured = currencyCodeFor(currencySymbol);
  if (configured === null) {
    return false;
  }
  return currency.toUpperCase() !== configured;
}

export function match(
  x: Extraction,
  senderDomain: string | null,
  subs: Subscription[],
  currencySymbol: string,
): MatchResult {
  if (x.kind === 'other') {
    return { kind: 'none' };
  }
  if (x.service === null) {
    return { kind: 'unreadable' };
  }

  const service = x.service;
  const sender = senderDomain === null ? null : senderDomain.toLowerCase();
  const senderCounts =
    sender !== null &&
    !isIgnoredSender(sender) &&
    !isSharedSender(sender, subs);

  const base = {
    service,
    amountCents: x.amountCents,
    currency: x.currency,
    cycle: x.cycle,
    effectiveDate: x.effectiveDate,
    lowConfidence: x.confidence === 'low',
    currencyDiffers: currencyDiffers(x.currency, currencySymbol),
  };

  const subscription = findSubscription(service, sender, senderCounts, subs);
  if (subscription !== undefined) {
    if (x.amountCents === null) {
      return { kind: 'none' };
    }

    const sameCycle = x.cycle === null || x.cycle === subscription.cycle;
    if (sameCycle && x.amountCents === subscription.priceCents) {
      return { kind: 'none' };
    }

    return {
      kind: 'finding',
      draft: {
        ...base,
        subscriptionId: subscription.id,
        targetKey: `sub:${subscription.id}`,
        kind: 'price_change',
        cycleDiffers:
          x.cycle !== null && x.cycle !== subscription.cycle,
      },
    };
  }

  return {
    kind: 'finding',
    draft: {
      ...base,
      subscriptionId: null,
      targetKey:
        senderCounts && sender !== null
          ? `domain:${sender}`
          : `name:${service.trim().toLowerCase()}`,
      kind: 'new_subscription',
      cycleDiffers: false,
    },
  };
}

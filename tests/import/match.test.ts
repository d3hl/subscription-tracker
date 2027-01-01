import { describe, expect, it } from 'vitest';

import { createImportStore } from '../../src/db/imports.js';
import { openDb } from '../../src/db/open.js';
import type { Subscription } from '../../src/domain/types.js';
import type { Extraction } from '../../src/import/extract.js';
import { currencyCodeFor, match } from '../../src/import/match.js';

function sub(overrides: Partial<Subscription> = {}): Subscription {
  return {
    id: 1,
    name: 'Streamly',
    priceCents: 1549,
    cycle: 'monthly',
    nextDate: '2027-01-15',
    anchorDay: 15,
    autoRenews: true,
    reminderDays: 3,
    category: null,
    notes: null,
    status: 'active',
    resumeDate: null,
    emailSender: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function extraction(overrides: Partial<Extraction> = {}): Extraction {
  return {
    kind: 'receipt',
    service: 'Streamly',
    amountCents: 1549,
    currency: 'EUR',
    cycle: 'monthly',
    effectiveDate: '2027-01-01',
    confidence: 'high',
    ...overrides,
  };
}

describe('currencyCodeFor', () => {
  it('maps known symbols after trimming', () => {
    expect(currencyCodeFor('€')).toBe('EUR');
    expect(currencyCodeFor(' $ ')).toBe('USD');
    expect(currencyCodeFor('US$')).toBe('USD');
    expect(currencyCodeFor('£')).toBe('GBP');
    expect(currencyCodeFor('¥')).toBe('JPY');
    expect(currencyCodeFor('S$')).toBe('SGD');
    expect(currencyCodeFor('A$')).toBe('AUD');
    expect(currencyCodeFor('C$')).toBe('CAD');
    expect(currencyCodeFor('₹')).toBe('INR');
  });

  it('accepts three-letter codes in any case', () => {
    expect(currencyCodeFor('eur')).toBe('EUR');
    expect(currencyCodeFor('EUR')).toBe('EUR');
    expect(currencyCodeFor(' usd ')).toBe('USD');
    expect(currencyCodeFor('Chf')).toBe('CHF');
  });

  it('returns null for anything else', () => {
    expect(currencyCodeFor('')).toBeNull();
    expect(currencyCodeFor('   ')).toBeNull();
    expect(currencyCodeFor('kr')).toBeNull();
    expect(currencyCodeFor('EURO')).toBeNull();
    expect(currencyCodeFor('12$')).toBeNull();
  });
});

describe('match other and unreadable', () => {
  it('gives none for an other email even with a known service', () => {
    expect(
      match(
        extraction({ kind: 'other', service: 'Streamly' }),
        'vendor.example.test',
        [sub()],
        '€',
      ),
    ).toEqual({ kind: 'none' });
  });

  it('gives unreadable when service is null, even when the sender matches', () => {
    const subs = [sub({ emailSender: 'vendor.example.test' })];
    expect(
      match(
        extraction({ service: null }),
        'vendor.example.test',
        subs,
        '€',
      ),
    ).toEqual({ kind: 'unreadable' });
    expect(match(extraction({ service: null }), null, subs, '€')).toEqual({
      kind: 'unreadable',
    });
  });
});

describe('match known subscription', () => {
  it('gives none when cents and cycle are equal', () => {
    expect(
      match(extraction({ amountCents: 1549 }), null, [sub()], '€'),
    ).toEqual({ kind: 'none' });
  });

  it('gives none when cents are equal and the extracted cycle is null', () => {
    expect(
      match(
        extraction({ amountCents: 1549, cycle: null }),
        null,
        [sub()],
        '€',
      ),
    ).toEqual({ kind: 'none' });
  });

  it('gives none when the amount is null', () => {
    expect(
      match(
        extraction({ amountCents: null, cycle: 'yearly' }),
        null,
        [sub()],
        '€',
      ),
    ).toEqual({ kind: 'none' });
  });

  it('reports a price change when the cents differ', () => {
    const result = match(
      extraction({
        amountCents: 1799,
        currency: 'EUR',
        cycle: 'monthly',
        effectiveDate: '2027-01-03',
      }),
      'vendor.example.test',
      [sub({ id: 7, priceCents: 1549 })],
      '€',
    );

    expect(result).toEqual({
      kind: 'finding',
      draft: {
        subscriptionId: 7,
        targetKey: 'sub:7',
        kind: 'price_change',
        service: 'Streamly',
        amountCents: 1799,
        currency: 'EUR',
        cycle: 'monthly',
        effectiveDate: '2027-01-03',
        lowConfidence: false,
        cycleDiffers: false,
        currencyDiffers: false,
      },
    });
  });

  it('reports a price change with cycleDiffers false when the extracted cycle is null', () => {
    const result = match(
      extraction({ amountCents: 1799, cycle: null }),
      null,
      [sub()],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        kind: 'price_change',
        cycle: null,
        cycleDiffers: false,
      },
    });
  });

  it('reports a price change with cycleDiffers when the cycle differs', () => {
    const yearly = match(
      extraction({ amountCents: 12000, cycle: 'yearly' }),
      null,
      [sub({ priceCents: 1000, cycle: 'monthly' })],
      '€',
    );

    expect(yearly.kind).toBe('finding');
    if (yearly.kind !== 'finding') {
      throw new Error('expected a finding');
    }
    expect(yearly.draft.kind).toBe('price_change');
    expect(yearly.draft.cycleDiffers).toBe(true);
    expect(yearly.draft.amountCents).toBe(12000);
    expect(yearly.draft.cycle).toBe('yearly');

    const sameAmount = match(
      extraction({ amountCents: 1000, cycle: 'yearly' }),
      null,
      [sub({ priceCents: 1000, cycle: 'monthly' })],
      '€',
    );

    expect(sameAmount.kind).toBe('finding');
    if (sameAmount.kind !== 'finding') {
      throw new Error('expected a finding');
    }
    expect(sameAmount.draft.kind).toBe('price_change');
    expect(sameAmount.draft.cycleDiffers).toBe(true);
  });

  it('matches names trimmed and without regard to case, and still falls back to name for a non-matching sender', () => {
    const result = match(
      extraction({ service: '  streamly ', amountCents: 1799 }),
      'vendor.example.test',
      [sub({ name: 'Streamly' })],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: 1,
        targetKey: 'sub:1',
        kind: 'price_change',
        service: '  streamly ',
      },
    });
  });

  it('prefers a subscription found by emailSender over one found by name', () => {
    const result = match(
      extraction({ service: 'Streamly', amountCents: 1799 }),
      'Sender.Example.Test',
      [
        sub({ id: 1, name: 'Streamly', priceCents: 1799 }),
        sub({
          id: 2,
          name: 'Cloudnote',
          priceCents: 1549,
          emailSender: 'sender.example.test',
        }),
      ],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: 2,
        targetKey: 'sub:2',
        kind: 'price_change',
      },
    });
  });

  it('matches emailSender without regard to letter case', () => {
    const result = match(
      extraction({ service: 'Other Name', amountCents: 1799 }),
      'BILLING.EXAMPLE.TEST',
      [
        sub({ id: 3, name: 'Streamly', emailSender: 'Billing.Example.Test' }),
      ],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: 3,
        targetKey: 'sub:3',
        kind: 'price_change',
      },
    });
  });

  it('matches a cancelled subscription', () => {
    const result = match(
      extraction({ amountCents: 1799 }),
      null,
      [sub({ id: 4, name: 'Streamly', status: 'cancelled' })],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: 4,
        targetKey: 'sub:4',
        kind: 'price_change',
      },
    });
  });

  it('prefers active, trial or paused over cancelled or expired, then the lowest id', () => {
    const cancelled = sub({ id: 1, name: 'Streamly', status: 'cancelled' });
    const active = sub({ id: 2, name: 'Streamly', status: 'active' });

    const firstOrder = match(
      extraction({ amountCents: 1799 }),
      null,
      [cancelled, active],
      '€',
    );
    const secondOrder = match(
      extraction({ amountCents: 1799 }),
      null,
      [active, cancelled],
      '€',
    );

    expect(firstOrder).toMatchObject({
      kind: 'finding',
      draft: { subscriptionId: 2, targetKey: 'sub:2' },
    });
    expect(secondOrder).toMatchObject({
      kind: 'finding',
      draft: { subscriptionId: 2, targetKey: 'sub:2' },
    });

    const lowestId = match(
      extraction({ amountCents: 1799 }),
      null,
      [
        sub({ id: 9, name: 'Streamly', status: 'paused' }),
        sub({ id: 3, name: 'Streamly', status: 'trial' }),
      ],
      '€',
    );

    expect(lowestId).toMatchObject({
      kind: 'finding',
      draft: { subscriptionId: 3, targetKey: 'sub:3' },
    });
  });
});

describe('match ignored senders', () => {
  it.each(['stripe.com', 'paypal.com', 'apple.com', 'google.com', 'paddle.com'])(
    'ignores receipts from %s',
    (domain) => {
      const result = match(
        extraction({ service: 'NewThing', amountCents: 888 }),
        domain,
        [sub({ id: 1, name: 'Streamly', emailSender: domain })],
        '€',
      );

      expect(result).toMatchObject({
        kind: 'finding',
        draft: {
          subscriptionId: null,
          targetKey: 'name:newthing',
          kind: 'new_subscription',
        },
      });
    },
  );

  it('ignores subdomains but not lookalike domains', () => {
    const apple = match(
      extraction({ service: 'NewThing' }),
      'email.apple.com',
      [],
      '€',
    );
    expect(apple).toMatchObject({
      kind: 'finding',
      draft: { targetKey: 'name:newthing' },
    });

    const lookalike = match(
      extraction({ service: 'NewThing' }),
      'notstripe.com',
      [],
      '€',
    );
    expect(lookalike).toMatchObject({
      kind: 'finding',
      draft: { targetKey: 'domain:notstripe.com' },
    });
  });

  it('ignores a subscription sender in any letter case', () => {
    const result = match(
      extraction({ service: 'NewThing' }),
      'BILLING.STRIPE.COM',
      [sub({ name: 'Streamly', emailSender: 'billing.stripe.com' })],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: null,
        targetKey: 'name:newthing',
        kind: 'new_subscription',
      },
    });
  });

  it('gives different name keys to two new services from stripe.com', () => {
    const first = match(
      extraction({ service: 'Alpha' }),
      'stripe.com',
      [],
      '€',
    );
    const second = match(
      extraction({ service: 'Beta' }),
      'stripe.com',
      [],
      '€',
    );

    expect(first).toMatchObject({
      kind: 'finding',
      draft: { targetKey: 'name:alpha' },
    });
    expect(second).toMatchObject({
      kind: 'finding',
      draft: { targetKey: 'name:beta' },
    });
  });
});

describe('match shared emailSender', () => {
  it('matches by name when two subscriptions share an emailSender', () => {
    const result = match(
      extraction({ service: 'Cloudnote', amountCents: 1999 }),
      'billing.shared.example.test',
      [
        sub({
          id: 1,
          name: 'Streamly',
          priceCents: 1549,
          emailSender: 'billing.shared.example.test',
        }),
        sub({
          id: 2,
          name: 'Cloudnote',
          priceCents: 1499,
          emailSender: 'billing.shared.example.test',
        }),
      ],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: 2,
        targetKey: 'sub:2',
        kind: 'price_change',
      },
    });
  });

  it('treats the sender as ignored when neither shared-sender subscription matches the name', () => {
    const result = match(
      extraction({ service: 'NewThing', amountCents: 999 }),
      'billing.shared.example.test',
      [
        sub({
          id: 1,
          name: 'Streamly',
          emailSender: 'billing.shared.example.test',
        }),
        sub({
          id: 2,
          name: 'Cloudnote',
          emailSender: 'billing.shared.example.test',
        }),
      ],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        subscriptionId: null,
        targetKey: 'name:newthing',
        kind: 'new_subscription',
      },
    });
  });
});

describe('match unknown service', () => {
  it.each(['receipt', 'signup', 'price_change'] as const)(
    'reports a new_subscription for an unknown %s, even with null amount and cycle',
    (kind) => {
      const result = match(
        extraction({
          kind,
          service: ' NewThing ',
          amountCents: null,
          cycle: null,
          effectiveDate: null,
          currency: null,
        }),
        null,
        [sub()],
        '€',
      );

      expect(result).toEqual({
        kind: 'finding',
        draft: {
          subscriptionId: null,
          targetKey: 'name:newthing',
          kind: 'new_subscription',
          service: ' NewThing ',
          amountCents: null,
          currency: null,
          cycle: null,
          effectiveDate: null,
          lowConfidence: false,
          cycleDiffers: false,
          currencyDiffers: false,
        },
      });
    },
  );

  it('uses the lower-case domain key when the sender counts', () => {
    const result = match(
      extraction({ service: 'NewThing', amountCents: 500, cycle: 'monthly' }),
      'Vendor.Example.Test',
      [sub()],
      '€',
    );

    expect(result.kind).toBe('finding');
    if (result.kind !== 'finding') {
      throw new Error('expected a finding');
    }
    expect(result.draft.subscriptionId).toBeNull();
    expect(result.draft.kind).toBe('new_subscription');
    expect(result.draft.targetKey).toBe('domain:vendor.example.test');
    expect(result.draft.cycleDiffers).toBe(false);
  });
});

describe('match finding flags', () => {
  it('marks currencyDiffers only when both currencies are known and differ', () => {
    const usdVsEuro = match(
      extraction({ service: 'NewThing', currency: 'USD' }),
      null,
      [],
      '€',
    );
    const usdVsKrone = match(
      extraction({ service: 'NewThing', currency: 'USD' }),
      null,
      [],
      'kr',
    );
    const nullVsEuro = match(
      extraction({ service: 'NewThing', currency: null }),
      null,
      [],
      '€',
    );
    const lowerSetting = match(
      extraction({ service: 'NewThing', currency: 'EUR' }),
      null,
      [],
      'eur',
    );
    const upperSetting = match(
      extraction({ service: 'NewThing', currency: 'EUR' }),
      null,
      [],
      'EUR',
    );
    const symbolUsd = match(
      extraction({ service: 'NewThing', currency: 'USD' }),
      null,
      [],
      '$',
    );

    expect(usdVsEuro).toMatchObject({
      kind: 'finding',
      draft: { currencyDiffers: true },
    });
    expect(usdVsKrone).toMatchObject({
      kind: 'finding',
      draft: { currencyDiffers: false },
    });
    expect(nullVsEuro).toMatchObject({
      kind: 'finding',
      draft: { currencyDiffers: false },
    });
    expect(lowerSetting).toMatchObject({
      kind: 'finding',
      draft: { currencyDiffers: false },
    });
    expect(upperSetting).toMatchObject({
      kind: 'finding',
      draft: { currencyDiffers: false },
    });
    expect(symbolUsd).toMatchObject({
      kind: 'finding',
      draft: { currencyDiffers: false },
    });
  });

  it('marks low confidence without suppressing the finding', () => {
    const result = match(
      extraction({ confidence: 'low', amountCents: 1799 }),
      null,
      [sub()],
      '€',
    );

    expect(result).toMatchObject({
      kind: 'finding',
      draft: {
        kind: 'price_change',
        subscriptionId: 1,
        lowConfidence: true,
      },
    });
  });

  it('does not change its arguments', () => {
    const x = extraction({ service: 'NewThing', amountCents: 888 });
    const subs = [sub({ name: 'Other' })];
    Object.freeze(x);
    Object.freeze(subs[0]);
    Object.freeze(subs);

    const result = match(x, 'vendor.example.test', subs, '€');

    expect(result.kind).toBe('finding');
    expect(x).toEqual(extraction({ service: 'NewThing', amountCents: 888 }));
    expect(subs).toEqual([sub({ name: 'Other' })]);
  });
});

describe('match round-trip through ImportStore', () => {
  it('stores a draft with emailId and createdAt and reads the same values back', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);
    const email = store.insertEmail({
      messageId: '<roundtrip@example.test>',
      sender: 'billing@vendor.example.test',
      senderDomain: 'vendor.example.test',
      subject: 'Your receipt',
      receivedAt: '2027-01-01T10:00:00.000Z',
      text: 'Total 17.99',
    });

    const result = match(
      extraction({
        kind: 'signup',
        service: 'NewThing',
        amountCents: 1799,
        currency: 'EUR',
        cycle: 'monthly',
        effectiveDate: '2027-01-05',
        confidence: 'low',
      }),
      'vendor.example.test',
      [],
      '€',
    );

    expect(result.kind).toBe('finding');
    if (result.kind !== 'finding') {
      throw new Error('expected a finding');
    }

    const saved = store.upsertFinding({
      ...result.draft,
      emailId: email.id,
      createdAt: '2027-01-01T10:05:00.000Z',
    });

    expect(saved).toEqual({
      id: saved.id,
      ...result.draft,
      emailId: email.id,
      previousEmailId: null,
      state: 'open',
      notifiedAt: null,
      createdAt: '2027-01-01T10:05:00.000Z',
      decidedAt: null,
    });
    expect(store.openFindings()).toEqual([saved]);
    db.close();
  });
});

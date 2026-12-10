import { describe, expect, it } from 'vitest';

import { createImportStore } from '../../src/db/imports.js';
import { openDb } from '../../src/db/open.js';

function emailInput(overrides: Record<string, unknown> = {}) {
  return {
    messageId: '<a1@example.test>',
    sender: 'billing@vendor.example.test',
    senderDomain: 'vendor.example.test',
    subject: 'Your receipt',
    receivedAt: '2026-12-01T10:00:00.000Z',
    text: 'Total 17.99',
    ...overrides,
  };
}

function draft(emailId: number, overrides: Record<string, unknown> = {}) {
  return {
    emailId,
    subscriptionId: null,
    targetKey: 'sub:1',
    kind: 'price_change' as const,
    service: 'Streamly',
    amountCents: 1799,
    currency: 'EUR',
    cycle: 'monthly' as const,
    effectiveDate: '2026-12-03',
    lowConfidence: false,
    cycleDiffers: false,
    currencyDiffers: false,
    createdAt: '2026-12-01T10:05:00.000Z',
    ...overrides,
  };
}

describe('ImportStore emails', () => {
  it('round-trips an inserted email and finds it by message id', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);

    const inserted = store.insertEmail(emailInput());

    expect(typeof inserted.id).toBe('number');
    expect(inserted).toEqual({
      id: inserted.id,
      messageId: '<a1@example.test>',
      sender: 'billing@vendor.example.test',
      senderDomain: 'vendor.example.test',
      subject: 'Your receipt',
      receivedAt: '2026-12-01T10:00:00.000Z',
      status: 'received',
      attempts: 0,
      text: 'Total 17.99',
      extractionJson: null,
      error: null,
    });
    expect(store.findEmail('<a1@example.test>')).toEqual(inserted);
    expect(store.findEmail('<unknown@example.test>')).toBeUndefined();
    db.close();
  });

  it('rejects a duplicate message id', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);

    store.insertEmail(emailInput());

    expect(() => store.insertEmail(emailInput())).toThrow();
    db.close();
  });

  it('counts failures and clears text once attempts reach three', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);
    const inserted = store.insertEmail(emailInput());

    expect(store.markFailed(inserted.id, 'timeout')).toBe(1);
    expect(store.findEmail(inserted.messageId)).toMatchObject({
      status: 'failed',
      attempts: 1,
      text: 'Total 17.99',
      error: 'timeout',
    });
    expect(store.failedEmails().some((email) => email.id === inserted.id)).toBe(
      false,
    );

    expect(store.markFailed(inserted.id, 'timeout')).toBe(2);
    expect(store.findEmail(inserted.messageId)?.text).toBe('Total 17.99');
    expect(store.failedEmails().some((email) => email.id === inserted.id)).toBe(
      false,
    );

    expect(store.markFailed(inserted.id, 'timeout')).toBe(3);
    expect(store.findEmail(inserted.messageId)).toMatchObject({
      status: 'failed',
      attempts: 3,
      text: null,
      error: 'timeout',
    });
    expect(
      store.failedEmails().filter((email) => email.id === inserted.id),
    ).toHaveLength(1);
    db.close();
  });

  it('marks an email read, storing extraction and clearing text', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);
    const inserted = store.insertEmail(emailInput());

    store.markRead(inserted.id, '{"kind":"receipt"}');

    expect(store.findEmail(inserted.messageId)).toMatchObject({
      status: 'read',
      extractionJson: '{"kind":"receipt"}',
      text: null,
    });
    db.close();
  });
});

describe('ImportStore findings', () => {
  it('replaces the open finding for the same kind and target key', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);
    const first = store.insertEmail(emailInput());
    const second = store.insertEmail(
      emailInput({ messageId: '<a2@example.test>' }),
    );

    const original = store.upsertFinding(draft(first.id));
    expect(original.previousEmailId).toBeNull();
    expect(original.state).toBe('open');
    expect(original.notifiedAt).toBeNull();

    const replacement = store.upsertFinding(
      draft(second.id, {
        amountCents: 1999,
        effectiveDate: '2027-01-03',
        lowConfidence: true,
        cycleDiffers: true,
        currencyDiffers: true,
      }),
    );

    expect(replacement.emailId).toBe(second.id);
    expect(replacement.previousEmailId).toBe(first.id);
    expect(replacement.amountCents).toBe(1999);
    expect(replacement.currency).toBe('EUR');
    expect(replacement.cycle).toBe('monthly');
    expect(replacement.effectiveDate).toBe('2027-01-03');
    expect(replacement.lowConfidence).toBe(true);
    expect(replacement.cycleDiffers).toBe(true);
    expect(replacement.currencyDiffers).toBe(true);

    const open = store.openFindings();
    expect(open).toHaveLength(1);
    expect(open[0]).toEqual(replacement);

    store.upsertFinding(
      draft(second.id, { kind: 'new_subscription', targetKey: 'sub:1' }),
    );
    store.upsertFinding(draft(second.id, { targetKey: 'sub:2' }));
    expect(store.openFindings()).toHaveLength(3);
    db.close();
  });

  it('decides a finding and starts a fresh one next time', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);
    const first = store.insertEmail(emailInput());
    const second = store.insertEmail(
      emailInput({ messageId: '<a2@example.test>' }),
    );
    const finding = store.upsertFinding(draft(first.id));

    store.decide(finding.id, 'dismissed', '2026-12-02T09:00:00.000Z');

    expect(store.openFindings()).toEqual([]);
    const decided = db
      .prepare('SELECT * FROM findings WHERE id = ?')
      .get(finding.id) as Record<string, unknown>;
    expect(decided.state).toBe('dismissed');
    expect(decided.decided_at).toBe('2026-12-02T09:00:00.000Z');

    const fresh = store.upsertFinding(draft(second.id));
    expect(fresh.previousEmailId).toBeNull();
    expect(store.openFindings()).toHaveLength(1);
    db.close();
  });

  it('tracks which open findings have been notified', () => {
    const db = openDb(':memory:');
    const store = createImportStore(db);
    const email = store.insertEmail(emailInput());
    const finding = store.upsertFinding(draft(email.id));

    expect(store.unnotified()).toEqual([finding]);

    store.markNotified([finding.id], '2026-12-02T09:00:00.000Z');

    expect(store.unnotified()).toEqual([]);
    expect(
      db.prepare('SELECT notified_at FROM findings WHERE id = ?').get(finding.id),
    ).toEqual({ notified_at: '2026-12-02T09:00:00.000Z' });
    db.close();
  });
});

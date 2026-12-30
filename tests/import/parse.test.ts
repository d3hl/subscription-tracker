import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ownDomainsFor,
  parseEmail,
  senderDomain,
} from '../../src/import/parse.js';

const PLAIN_RECEIPT = [
  'From: StreamBox <billing@streambox.example.test>',
  'To: receipts@example.test',
  'Subject: Your StreamBox receipt',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Message-ID: <receipt-1@streambox.example.test>',
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'StreamBox receipt',
  'Plan: Standard',
  'Total: 12.49 EUR',
  '',
].join('\r\n');

const HTML_RECEIPT = [
  'From: StreamBox <billing@streambox.example.test>',
  'To: receipts@example.test',
  'Subject: Your StreamBox receipt',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Message-ID: <receipt-html@streambox.example.test>',
  'MIME-Version: 1.0',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<html>',
  '<head>',
  '  <title>Hidden title</title>',
  '  <style>.hidden { color: red; }</style>',
  '</head>',
  '<body>',
  '  <!-- secret comment -->',
  "  <script>alert('hidden script')</script>",
  '  <h1>StreamBox receipt</h1>',
  '  <p>Your plan &amp; renewal total is &euro;12.49&nbsp;per month.</p>',
  '  <table>',
  '    <tr><td>Plan</td><td>Standard</td></tr>',
  '    <tr><td>Amount</td><td>&#8364;12.49 &#x24;</td></tr>',
  '  </table>',
  '</body>',
  '</html>',
  '',
].join('\r\n');

const STYLED_HTML_RECEIPT = [
  'From: StreamBox <billing@streambox.example.test>',
  'To: receipts@example.test',
  'Subject: Your StreamBox receipt',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Message-ID: <receipt-styled-html@streambox.example.test>',
  'MIME-Version: 1.0',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<html><body>',
  '  <div>Total due &euro;12<sup>.49</sup></div>',
  '  <div>First line<br style="clear:both">Second line</div>',
  '</body></html>',
  '',
].join('\r\n');

const MULTIPART_RECEIPT = [
  'From: StreamBox <billing@streambox.example.test>',
  'To: receipts@example.test',
  'Subject: Your StreamBox receipt',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Message-ID: <receipt-multipart@streambox.example.test>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/alternative; boundary="stream-boundary"',
  '',
  '--stream-boundary',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Plain body total 7.50 USD.',
  '--stream-boundary',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<html><body><p>HTML body total 99.00 USD.</p></body></html>',
  '--stream-boundary--',
  '',
].join('\r\n');

const NO_ID_RAW = [
  'From: StreamBox <billing@streambox.example.test>',
  'To: receipts@example.test',
  'Subject: Receipt',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Amount due: 12.49 EUR',
].join('\r\n');

const OWN_DOMAINS = ['gmail.com', 'googlemail.com', 'own.example.test'];

const FORWARDED_MESSAGE = [
  '---------- Forwarded message ---------',
  'From: StreamBox <billing@streambox.example.test>',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Subject: Your StreamBox receipt',
  'To: receipts@gmail.com',
  '',
  'Total: 12.49 EUR',
].join('\n');

const ORIGINAL_MESSAGE = [
  '-------- Original Message --------',
  'From: StreamBox <billing@streambox.example.test>',
  'Date: Thu, 03 Dec 2026 10:00:00 +0000',
  'Subject: Your StreamBox receipt',
  'To: receipts@gmail.com',
  '',
  'Total: 12.49 EUR',
].join('\n');

afterEach(() => {
  vi.useRealTimers();
});

describe('parseEmail', () => {
  it('parses a plain-text receipt', async () => {
    const parsed = await parseEmail(
      Buffer.from(PLAIN_RECEIPT),
      OWN_DOMAINS,
    );

    expect(parsed.messageId).toBe('<receipt-1@streambox.example.test>');
    expect(parsed.from).toBe('billing@streambox.example.test');
    expect(parsed.senderDomain).toBe('streambox.example.test');
    expect(parsed.subject).toBe('Your StreamBox receipt');
    expect(parsed.receivedAt).toBe('2026-12-03T10:00:00.000Z');
    expect(parsed.text).toContain('StreamBox receipt');
    expect(parsed.text).toContain('Total: 12.49 EUR');
  });

  it('converts an HTML-only receipt to readable text', async () => {
    const parsed = await parseEmail(Buffer.from(HTML_RECEIPT), OWN_DOMAINS);
    const lines = parsed.text.split('\n');

    expect(parsed.text).not.toContain('<');
    expect(parsed.text).not.toContain('>');
    expect(parsed.text).not.toContain('Hidden title');
    expect(parsed.text).not.toContain('color: red');
    expect(parsed.text).not.toContain('hidden script');
    expect(parsed.text).not.toContain('secret comment');
    expect(parsed.text).not.toContain('&nbsp;');
    expect(parsed.text).not.toContain('\u00a0');
    expect(lines).toContain('StreamBox receipt');
    expect(lines).toContain(
      'Your plan & renewal total is €12.49 per month.',
    );
    expect(lines).toContain('Plan Standard');
    expect(lines).toContain('Amount €12.49 $');
  });

  it('keeps styled cents whole and breaks at attributed br tags', async () => {
    const parsed = await parseEmail(
      Buffer.from(STYLED_HTML_RECEIPT),
      OWN_DOMAINS,
    );
    const lines = parsed.text.split('\n');

    expect(lines).toContain('Total due €12.49');
    expect(lines).toContain('First line');
    expect(lines).toContain('Second line');
    expect(parsed.text).not.toContain('€12 .49');
    expect(parsed.text).not.toContain('First line Second line');
  });

  it('prefers the plain-text part over HTML', async () => {
    const parsed = await parseEmail(
      Buffer.from(MULTIPART_RECEIPT),
      OWN_DOMAINS,
    );

    expect(parsed.text).toContain('Plain body total 7.50 USD.');
    expect(parsed.text).not.toContain('HTML body');
    expect(parsed.text).not.toContain('99.00');
  });

  it('truncates the text to 8000 characters', async () => {
    const body = '0123456789'.repeat(900);
    const raw = [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Subject: Long receipt',
      'Date: Thu, 03 Dec 2026 10:00:00 +0000',
      'Content-Type: text/plain; charset=utf-8',
      '',
      body,
    ].join('\r\n');

    const parsed = await parseEmail(Buffer.from(raw), OWN_DOMAINS);

    expect(parsed.text).toHaveLength(8000);
    expect(parsed.text).toBe('0123456789'.repeat(800));
  });

  it('hashes the raw source when Message-ID is missing', async () => {
    const first = await parseEmail(Buffer.from(NO_ID_RAW), OWN_DOMAINS);
    const second = await parseEmail(Buffer.from(NO_ID_RAW), OWN_DOMAINS);

    expect(first.messageId).toBe(
      'sha256:1f8eda43f4546ce2c76711c027bbb4d84df981522e3f5151b138a9cc283874a6',
    );
    expect(first.messageId).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(second.messageId).toBe(first.messageId);
  });

  it('uses parse time without a valid Date and an empty subject', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T12:34:56.789Z'));

    const invalidDate = [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Date: definitely not a date',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'No subject here',
    ].join('\r\n');
    const missingDate = [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'No subject here either',
    ].join('\r\n');

    const parsedInvalid = await parseEmail(
      Buffer.from(invalidDate),
      OWN_DOMAINS,
    );
    const parsedMissing = await parseEmail(
      Buffer.from(missingDate),
      OWN_DOMAINS,
    );

    expect(parsedInvalid.receivedAt).toBe('2026-12-30T12:34:56.789Z');
    expect(parsedInvalid.subject).toBe('');
    expect(parsedMissing.receivedAt).toBe('2026-12-30T12:34:56.789Z');
    expect(parsedMissing.subject).toBe('');
  });
});

describe('ownDomainsFor', () => {
  it('returns Gmail domains and the lowercased account domain without duplicates', () => {
    expect(ownDomainsFor('receipts@gmail.com')).toEqual([
      'gmail.com',
      'googlemail.com',
    ]);
    expect(ownDomainsFor('receipts@googlemail.com')).toEqual([
      'gmail.com',
      'googlemail.com',
    ]);
    expect(ownDomainsFor('Receipts@Example.Test')).toEqual([
      'gmail.com',
      'googlemail.com',
      'example.test',
    ]);
    expect(ownDomainsFor('Receipts@Example.Test')).not.toContain('proton.me');
    expect(ownDomainsFor('Receipts@Example.Test')).not.toContain(
      'protonmail.com',
    );
    expect(ownDomainsFor('Receipts@Example.Test')).not.toContain('pm.me');
  });
});

describe('senderDomain', () => {
  it('uses the vendor domain from From', () => {
    expect(
      senderDomain(
        {
          from: 'StreamBox <billing@streambox.example.test>',
          text: '',
        },
        OWN_DOMAINS,
      ),
    ).toBe('streambox.example.test');
    expect(
      senderDomain(
        { from: 'BILLING@STREAMBOX.EXAMPLE.TEST', text: '' },
        OWN_DOMAINS,
      ),
    ).toBe('streambox.example.test');
  });

  it('falls back to the first non-own Reply-To for an own-domain From', () => {
    expect(
      senderDomain(
        {
          from: 'receipts@gmail.com',
          replyTo: [
            'alias@own.example.test',
            'Billing@Vendor.Example.Test',
          ],
          text: '',
        },
        OWN_DOMAINS,
      ),
    ).toBe('vendor.example.test');
  });

  it('falls back to the forwarded header block for an own-domain From', () => {
    expect(
      senderDomain(
        { from: 'receipts@gmail.com', text: FORWARDED_MESSAGE },
        OWN_DOMAINS,
      ),
    ).toBe('streambox.example.test');
    expect(
      senderDomain(
        { from: 'receipts@gmail.com', text: ORIGINAL_MESSAGE },
        OWN_DOMAINS,
      ),
    ).toBe('streambox.example.test');
  });

  it('returns null when no vendor domain is available', () => {
    expect(
      senderDomain({ from: 'receipts@gmail.com', text: 'plain body' }, OWN_DOMAINS),
    ).toBeNull();
    expect(
      senderDomain(
        {
          from: 'receipts@gmail.com',
          replyTo: ['other@gmail.com', 'alias@own.example.test'],
          text: 'plain body',
        },
        OWN_DOMAINS,
      ),
    ).toBeNull();
    expect(
      senderDomain(
        {
          from: 'receipts@gmail.com',
          text: '---------- Forwarded message ---------\nFrom: Me <me@own.example.test>\n\nBody',
        },
        OWN_DOMAINS,
      ),
    ).toBeNull();
    expect(senderDomain({ text: '' }, OWN_DOMAINS)).toBeNull();
  });
});

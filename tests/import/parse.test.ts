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

function rawHtmlEmail(body: string): Buffer {
  return Buffer.from(
    [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Subject: D3S-488 HTML receipt',
      'Date: Thu, 03 Dec 2026 10:00:00 +0000',
      'Message-ID: <d3s-488@streambox.example.test>',
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=utf-8',
      '',
      body,
    ].join('\r\n'),
  );
}

describe('D3S-488 content handling', () => {
  it('uses HTML when the plain-text part is only whitespace', async () => {
    const raw = [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Subject: D3S-488 blank text part',
      'Date: Thu, 03 Dec 2026 10:00:00 +0000',
      'Message-ID: <d3s-488-blank@streambox.example.test>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/alternative; boundary="d3s-488-boundary"',
      '',
      '--d3s-488-boundary',
      'Content-Type: text/plain; charset=utf-8',
      '',
      '  ',
      '\t',
      '--d3s-488-boundary',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<html><body><p>Total 17.99</p></body></html>',
      '--d3s-488-boundary--',
      '',
    ].join('\r\n');

    const parsed = await parseEmail(Buffer.from(raw), OWN_DOMAINS);

    expect(parsed.text).toBe('Total 17.99');
  });

  it('returns empty text when plain text is blank and there is no HTML', async () => {
    const raw = [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Subject: D3S-488 blank only part',
      'Date: Thu, 03 Dec 2026 10:00:00 +0000',
      'Content-Type: text/plain; charset=utf-8',
      '',
      '   ',
      '\t',
    ].join('\r\n');

    const parsed = await parseEmail(Buffer.from(raw), OWN_DOMAINS);

    expect(parsed.text).toBe('');
  });

  it('keeps using a normal plain-text part', async () => {
    const raw = [
      'From: StreamBox <billing@streambox.example.test>',
      'To: receipts@example.test',
      'Subject: D3S-488 normal text part',
      'Date: Thu, 03 Dec 2026 10:00:00 +0000',
      'MIME-Version: 1.0',
      'Content-Type: multipart/alternative; boundary="d3s-488-normal"',
      '',
      '--d3s-488-normal',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Plain total 8.25 USD.',
      '--d3s-488-normal',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<html><body><p>HTML total 99.00 USD.</p></body></html>',
      '--d3s-488-normal--',
      '',
    ].join('\r\n');

    const parsed = await parseEmail(Buffer.from(raw), OWN_DOMAINS);

    expect(parsed.text).toContain('Plain total 8.25 USD.');
    expect(parsed.text).not.toContain('HTML total');
  });

  it('starts and ends lines for block-styled inline spans', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<html><body><span style="display:block">Monthly plan</span><span style="display:block">Total due €12.49</span></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('Monthly plan\nTotal due €12.49');
  });

  it('keeps inline sup cents joined', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail('<html><body><div>Total due €12<sup>.49</sup></div></body></html>'),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('Total due €12.49');
  });

  it('reads only an exact display:block style on inline tags', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        [
          '<html><body>',
          '<span style="display:inline-block">Inline</span>',
          '<span data-style="display:block">Same line</span>',
          '<span style="color:red; display: block">Next line</span>',
          '</body></html>',
        ].join(''),
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('InlineSame line\nNext line');
  });

  it('ends block-styled lines at the matching closing tag when nested', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<html><body><span style="display:block">A<span>B</span>C</span><span>A<span style="display:block">B</span>C</span></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('ABC\nA\nB\nC');
  });

  it('still shows body text when head is not closed', async () => {
    const withBody = await parseEmail(
      rawHtmlEmail(
        '<html><head><title>Hidden title</title><body><p>Total 17.99</p></body></html>',
      ),
      OWN_DOMAINS,
    );
    const withoutBodyTag = await parseEmail(
      rawHtmlEmail(
        '<html><head><title>Hidden title</title><p>Total 18.00</p></html>',
      ),
      OWN_DOMAINS,
    );

    expect(withBody.text).toContain('Total 17.99');
    expect(withBody.text).not.toContain('Hidden title');
    expect(withoutBodyTag.text).toContain('Total 18.00');
    expect(withoutBodyTag.text).not.toContain('Hidden title');
  });

  it('hides the rest after an unclosed comment, style or script', async () => {
    const comment = await parseEmail(
      rawHtmlEmail('<html><body>Before<!-- unclosed <p>After</p></body></html>'),
      OWN_DOMAINS,
    );
    const style = await parseEmail(
      rawHtmlEmail('<html><body>Before<style>p { color: red; }'),
      OWN_DOMAINS,
    );
    const script = await parseEmail(
      rawHtmlEmail('<html><body>Before<script>alert(1)'),
      OWN_DOMAINS,
    );

    expect(comment.text).toBe('Before');
    expect(style.text).toBe('Before');
    expect(script.text).toBe('Before');
  });

  it('keeps a trailing < without > and keeps header text', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail('<html><body><header>Header text</header><p>Total < 12'),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('Header text\nTotal < 12');
  });
});

describe('D3S-488 malformed input performance', () => {
  it('parses 100 KB of unclosed comments quickly', async () => {
    const html = '<!-- '.repeat(20_000);
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('');
    expect(elapsed).toBeLessThan(1000);
  });

  it('parses 50 KB of bare less-than signs quickly', async () => {
    const html = '<'.repeat(50_000);
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('<'.repeat(8000));
    expect(elapsed).toBeLessThan(1000);
  });

  it('parses 200 KB of unclosed style tags quickly', async () => {
    const html = '<style>'.repeat(28_572);
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('');
    expect(elapsed).toBeLessThan(1000);
  });

  it('parses a forwarded From line with 50 KB of punctuation quickly', async () => {
    const raw = [
      'From: Receipts <receipts@gmail.com>',
      'To: receipts@example.test',
      'Subject: D3S-488 forwarded',
      'Date: Thu, 03 Dec 2026 10:00:00 +0000',
      'Message-ID: <d3s-488-forwarded@example.test>',
      'Content-Type: text/plain; charset=utf-8',
      '',
      '---------- Forwarded message ---------',
      `From: a@${')'.repeat(50_000)}x`,
      '',
      'Total: 12.49 EUR',
    ].join('\r\n');
    const start = performance.now();
    const parsed = await parseEmail(Buffer.from(raw), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.from).toBe('receipts@gmail.com');
    expect(elapsed).toBeLessThan(1000);
  });
});

describe('D3S-488 review fixes', () => {
  it('keeps offsets when style content contains an expanding uppercase letter', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<html><body><style>/* İ */</style>17.99 EUR</body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('17.99 EUR');
  });

  it('treats a less-than sign that does not start markup as text', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<html><body><div>Plan costs < 12.49 EUR</div></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('Plan costs < 12.49 EUR');
  });

  it('skips nested templates in the head and keeps the head state', async () => {
    const single = await parseEmail(
      rawHtmlEmail(
        '<html><head><template><div>Total 0.00</div></template></head><body><p>Total 17.99</p></body></html>',
      ),
      OWN_DOMAINS,
    );
    const nested = await parseEmail(
      rawHtmlEmail(
        '<html><head><template><template><p>Inner 0.00</p></template><p>Outer 0.50</p></template></head><body><p>Total 17.99</p></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(single.text).toBe('Total 17.99');
    expect(nested.text).toBe('Total 17.99');
  });

  it('keeps the base behaviour for an unclosed template in the head', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<html><head><template><div>Total 17.99</div></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('Total 17.99');
  });

  it('starts and ends lines for display:block with !important', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<html><body><span style="display:block !important">Monthly plan</span><span style="display:block!important">Total due €12.49</span></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toBe('Monthly plan\nTotal due €12.49');
  });

  it('tracks attribute quotes when finding the end of a tag', async () => {
    const quoted = await parseEmail(
      rawHtmlEmail(
        '<html><body><span title="Qty > 1" style="display:block">Total 17.99</span></body></html>',
      ),
      OWN_DOMAINS,
    );
    const unquoted = await parseEmail(
      rawHtmlEmail(
        '<html><body><span title=a"b style="display:block">Total 17.99</span></body></html>',
      ),
      OWN_DOMAINS,
    );
    const inName = await parseEmail(
      rawHtmlEmail(
        '<html><body><span ti"tle=Qty style="display:block">Total 17.99</span></body></html>',
      ),
      OWN_DOMAINS,
    );
    const unterminated = await parseEmail(
      rawHtmlEmail(
        '<html><body><div title="unterminated>Total 17.99</div></body></html>',
      ),
      OWN_DOMAINS,
    );

    expect(quoted.text).toBe('Total 17.99');
    expect(unquoted.text).toBe('Total 17.99');
    expect(inName.text).toBe('Total 17.99');
    expect(unterminated.text).toBe('Total 17.99');
  });

  it('parses many tags with an unterminated quoted attribute quickly', async () => {
    const html = '<span title=">'.repeat(20_000);
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('');
    expect(elapsed).toBeLessThan(1000);
  });

  it('parses many unclosed template openings in the head quickly', async () => {
    const html =
      '<html><head>' +
      '<template>'.repeat(20_000) +
      '<body><p>Total 17.99</p></body></html>';
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('Total 17.99');
    expect(elapsed).toBeLessThan(1000);
  });
});

describe('D3S-488 review fixes 2', () => {
  it('parses many tags with an unclosed quoted greater-than quickly', async () => {
    const html = '<a x=">'.repeat(20_000);
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('');
    expect(elapsed).toBeLessThan(1000);
  });

  it('parses many quoted greater-than tags inside a head template quickly', async () => {
    const html =
      '<html><head><template>' +
      '<a x=">'.repeat(20_000) +
      '</template></head><body><p>Total 17.99</p></body></html>';
    const start = performance.now();
    const parsed = await parseEmail(rawHtmlEmail(html), OWN_DOMAINS);
    const elapsed = performance.now() - start;

    expect(parsed.text).toBe('Total 17.99');
    expect(elapsed).toBeLessThan(1000);
  });

  it('does not start a quoted value after an equals sign inside an unquoted value', async () => {
    const parsed = await parseEmail(
      rawHtmlEmail(
        '<a href=https://x.example.test/?q="abc>Total 17.99</a><span style="color:red">Paid</span>',
      ),
      OWN_DOMAINS,
    );

    expect(parsed.text).toContain('Total 17.99');
  });
});

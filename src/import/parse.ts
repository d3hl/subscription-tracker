import { createHash } from 'node:crypto';
import PostalMime, { type Address } from 'postal-mime';

const MAX_TEXT_LENGTH = 8000;

export interface ParsedEmail {
  messageId: string;
  from: string | null;
  senderDomain: string | null;
  subject: string;
  receivedAt: string;
  text: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: '\u00a0',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
  times: '×',
  divide: '÷',
  deg: '°',
  plusmn: '±',
  sect: '§',
  para: '¶',
  laquo: '«',
  raquo: '»',
  micro: 'µ',
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z][a-zA-Z0-9]+));/g,
    (match, hex: string | undefined, decimal: string | undefined, name: string | undefined) => {
      if (hex !== undefined) {
        const codePoint = Number.parseInt(hex, 16);
        return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
      }
      if (decimal !== undefined) {
        const codePoint = Number.parseInt(decimal, 10);
        return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
      }
      if (name !== undefined) {
        return NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? match;
      }
      return match;
    },
  );
}

function htmlToText(html: string): string {
  const withoutHiddenParts = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(head|style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');

  const withBreaks = withoutHiddenParts
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(
      /<\/?(?:p|div|tr|li|h[1-6]|table|thead|tbody|tfoot|section|article|header|footer|blockquote|pre|ul|ol|dl|dt|dd)\b[^>]*>/gi,
      '\n',
    )
    .replace(/<\/?(?:td|th)\b[^>]*>/gi, ' ')
    .replace(
      /<\/?(?:sup|sub|span|b|strong|i|em|u|small|font|a)\b[^>]*>/gi,
      '',
    )
    .replace(/<[^>]*>/g, ' ');

  const decoded = decodeEntities(withBreaks).replace(/\u00a0/g, ' ');

  return decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

function addressesOf(value: Address | Address[] | undefined): string[] {
  if (value === undefined) {
    return [];
  }

  const items = Array.isArray(value) ? value : [value];
  const addresses: string[] = [];

  for (const item of items) {
    const address = (item as { address?: unknown }).address;
    if (typeof address === 'string') {
      if (address.trim() !== '') {
        addresses.push(address.trim());
      }
      continue;
    }

    const group = (item as { group?: unknown }).group;
    if (Array.isArray(group)) {
      for (const member of group as Array<{ address?: unknown }>) {
        if (typeof member.address === 'string' && member.address.trim() !== '') {
          addresses.push(member.address.trim());
        }
      }
    }
  }

  return addresses;
}

function domainOf(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  let address = value.trim();
  if (address === '') {
    return null;
  }

  const angle = address.match(/<([^<>]+)>/);
  if (angle) {
    address = angle[1]!.trim();
  }

  const at = address.lastIndexOf('@');
  if (at <= 0 || at === address.length - 1) {
    return null;
  }

  const domain = address
    .slice(at + 1)
    .trim()
    .toLowerCase()
    .replace(/[).,;:>]+$/, '');

  if (domain === '' || /[\s<>@]/.test(domain)) {
    return null;
  }

  return domain;
}

export function ownDomainsFor(imapUser: string): string[] {
  const domains = ['gmail.com', 'googlemail.com'];
  const userDomain = domainOf(imapUser);
  if (userDomain !== null && !domains.includes(userDomain)) {
    domains.push(userDomain);
  }
  return domains;
}

function forwardedFromDomain(text: string, own: Set<string>): string | null {
  let insideForwarded = false;

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^-{2,}\s*(?:forwarded message|original message)\b/i.test(trimmed)) {
      insideForwarded = true;
      continue;
    }
    if (!insideForwarded) {
      continue;
    }

    const match = trimmed.match(/^from\s*:\s*(.+)$/i);
    if (match) {
      const domain = domainOf(match[1]);
      if (domain === null || own.has(domain)) {
        return null;
      }
      return domain;
    }
  }

  return null;
}

export function senderDomain(
  email: { from?: string; replyTo?: string[]; text: string },
  ownDomains: string[],
): string | null {
  const own = new Set(
    ownDomains
      .map((domain) => domain.trim().toLowerCase())
      .filter((domain) => domain !== ''),
  );

  const fromDomain = domainOf(email.from);
  if (fromDomain !== null && !own.has(fromDomain)) {
    return fromDomain;
  }
  if (fromDomain === null) {
    return null;
  }

  for (const replyTo of email.replyTo ?? []) {
    const replyDomain = domainOf(replyTo);
    if (replyDomain !== null && !own.has(replyDomain)) {
      return replyDomain;
    }
  }

  return forwardedFromDomain(email.text, own);
}

export async function parseEmail(
  source: Buffer,
  ownDomains: string[],
): Promise<ParsedEmail> {
  const email = await new PostalMime().parse(source);
  const fromAddresses = addressesOf(email.from);
  const from = fromAddresses[0] ?? null;
  const replyTo = addressesOf(email.replyTo);
  const htmlText = typeof email.html === 'string' ? htmlToText(email.html) : '';
  const fullText = email.text !== undefined ? email.text : htmlText;

  const rawMessageId = email.messageId?.trim();
  const messageId =
    rawMessageId && rawMessageId !== ''
      ? rawMessageId
      : `sha256:${createHash('sha256').update(source).digest('hex')}`;

  let receivedAt: string;
  const parsedDate = email.date === undefined ? null : new Date(email.date);
  if (parsedDate !== null && !Number.isNaN(parsedDate.getTime())) {
    receivedAt = parsedDate.toISOString();
  } else {
    receivedAt = new Date().toISOString();
  }

  return {
    messageId,
    from,
    senderDomain: senderDomain(
      {
        from: from ?? undefined,
        replyTo: replyTo.length > 0 ? replyTo : undefined,
        text: fullText,
      },
      ownDomains,
    ),
    subject: email.subject ?? '',
    receivedAt,
    text: fullText.slice(0, MAX_TEXT_LENGTH),
  };
}

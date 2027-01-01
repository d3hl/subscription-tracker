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

const BLOCK_TAG_NAMES = new Set([
  'p',
  'div',
  'tr',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'section',
  'article',
  'header',
  'footer',
  'blockquote',
  'pre',
  'ul',
  'ol',
  'dl',
  'dt',
  'dd',
]);

const CELL_TAG_NAMES = new Set(['td', 'th']);

const INLINE_TAG_NAMES = new Set([
  'sup',
  'sub',
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  'small',
  'font',
  'a',
]);

const HEAD_TAG_NAMES = new Set([
  'base',
  'basefont',
  'bgsound',
  'head',
  'link',
  'meta',
  'noframes',
  'noscript',
  'script',
  'style',
  'template',
  'title',
]);

const WHITESPACE_CHAR = /\s/;
const NON_WHITESPACE = /\S/;

interface TagInfo {
  closing: boolean;
  name: string;
  nameEnd: number;
}

function readTag(raw: string): TagInfo {
  const closing = raw.startsWith('/');
  const start = closing ? 1 : 0;
  let end = start;
  while (end < raw.length) {
    const code = raw.charCodeAt(end);
    const isWordChar =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code === 95;
    if (!isWordChar) {
      break;
    }
    end++;
  }
  return {
    closing,
    name: raw.slice(start, end).toLowerCase(),
    nameEnd: end,
  };
}

function styleHasDisplayBlock(style: string): boolean {
  let i = 0;
  while (i <= style.length) {
    let end = i;
    while (end < style.length && style[end] !== ';') {
      end++;
    }
    let colon = i;
    while (colon < end && style[colon] !== ':') {
      colon++;
    }
    if (colon < end) {
      const property = style.slice(i, colon).trim().toLowerCase();
      if (property === 'display') {
        const value = style.slice(colon + 1, end).trim().toLowerCase();
        if (value === 'block' || /^block\s*!\s*important$/.test(value)) {
          return true;
        }
      }
    }
    if (end >= style.length) {
      break;
    }
    i = end + 1;
  }
  return false;
}

function hasBlockDisplayStyle(raw: string, start: number): boolean {
  let i = start;
  while (i < raw.length) {
    while (i < raw.length && WHITESPACE_CHAR.test(raw[i]!)) {
      i++;
    }
    if (i >= raw.length) {
      break;
    }
    if (raw[i] === '/') {
      i++;
      continue;
    }
    const nameStart = i;
    while (i < raw.length) {
      const ch = raw[i]!;
      if (WHITESPACE_CHAR.test(ch) || ch === '=' || ch === '/' || ch === '>') {
        break;
      }
      i++;
    }
    if (i === nameStart) {
      i++;
      continue;
    }
    const attrName = raw.slice(nameStart, i).toLowerCase();
    while (i < raw.length && WHITESPACE_CHAR.test(raw[i]!)) {
      i++;
    }
    let value = '';
    if (i < raw.length && raw[i] === '=') {
      i++;
      while (i < raw.length && WHITESPACE_CHAR.test(raw[i]!)) {
        i++;
      }
      if (i < raw.length && (raw[i] === '"' || raw[i] === "'")) {
        const quote = raw[i]!;
        i++;
        const valueStart = i;
        while (i < raw.length && raw[i] !== quote) {
          i++;
        }
        value = raw.slice(valueStart, i);
        if (i < raw.length) {
          i++;
        }
      } else {
        const valueStart = i;
        while (i < raw.length && !WHITESPACE_CHAR.test(raw[i]!)) {
          i++;
        }
        value = raw.slice(valueStart, i);
      }
    }
    if (attrName === 'style' && styleHasDisplayBlock(value)) {
      return true;
    }
  }
  return false;
}

function asciiLowerCode(code: number): number {
  return code >= 65 && code <= 90 ? code + 32 : code;
}

function tagNameMatchesAt(html: string, pos: number, name: string): boolean {
  if (pos + name.length > html.length) {
    return false;
  }
  for (let k = 0; k < name.length; k++) {
    if (asciiLowerCode(html.charCodeAt(pos + k)) !== name.charCodeAt(k)) {
      return false;
    }
  }
  return true;
}

function findClosingTag(html: string, name: string, from: number): number {
  let pos = from;
  while (pos < html.length) {
    const lt = html.indexOf('</', pos);
    if (lt === -1) {
      return -1;
    }
    if (tagNameMatchesAt(html, lt + 2, name)) {
      let end = lt + 2 + name.length;
      while (end < html.length && WHITESPACE_CHAR.test(html[end]!)) {
        end++;
      }
      if (end < html.length && html[end] === '>') {
        return end + 1;
      }
    }
    pos = lt + 2;
  }
  return -1;
}

function isMarkupStart(html: string, index: number): boolean {
  if (index >= html.length) {
    return false;
  }
  const code = html.charCodeAt(index);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 33 ||
    code === 47 ||
    code === 63
  );
}

interface QuoteBounds {
  double: number;
  single: number;
}

const TAG_NAME_STATE = 0;
const BEFORE_ATTR_NAME_STATE = 1;
const ATTR_NAME_STATE = 2;
const AFTER_ATTR_NAME_STATE = 3;
const BEFORE_ATTR_VALUE_STATE = 4;
const QUOTED_VALUE_STATE = 5;
const UNQUOTED_VALUE_STATE = 6;

function findTagEnd(html: string, from: number, quotes: QuoteBounds): number {
  let state = TAG_NAME_STATE;
  let quote = '';
  for (let i = from; i < html.length; i++) {
    const ch = html[i]!;
    switch (state) {
      case TAG_NAME_STATE:
        if (ch === '>') {
          return i;
        }
        if (ch === '/' || WHITESPACE_CHAR.test(ch)) {
          state = BEFORE_ATTR_NAME_STATE;
        }
        break;
      case BEFORE_ATTR_NAME_STATE:
        if (ch === '>') {
          return i;
        }
        if (ch !== '/' && !WHITESPACE_CHAR.test(ch)) {
          state = ATTR_NAME_STATE;
        }
        break;
      case ATTR_NAME_STATE:
        if (ch === '>') {
          return i;
        }
        if (ch === '=') {
          state = BEFORE_ATTR_VALUE_STATE;
        } else if (ch === '/') {
          state = BEFORE_ATTR_NAME_STATE;
        } else if (WHITESPACE_CHAR.test(ch)) {
          state = AFTER_ATTR_NAME_STATE;
        }
        break;
      case AFTER_ATTR_NAME_STATE:
        if (ch === '>') {
          return i;
        }
        if (ch === '=') {
          state = BEFORE_ATTR_VALUE_STATE;
        } else if (ch === '/') {
          state = BEFORE_ATTR_NAME_STATE;
        } else if (!WHITESPACE_CHAR.test(ch)) {
          state = ATTR_NAME_STATE;
        }
        break;
      case BEFORE_ATTR_VALUE_STATE:
        if (ch === '>') {
          return i;
        }
        if (WHITESPACE_CHAR.test(ch)) {
          break;
        }
        if (ch === '"' || ch === "'") {
          if (i === (ch === '"' ? quotes.double : quotes.single)) {
            return -1;
          }
          quote = ch;
          state = QUOTED_VALUE_STATE;
          break;
        }
        state = UNQUOTED_VALUE_STATE;
        break;
      case QUOTED_VALUE_STATE:
        if (ch === quote) {
          state = BEFORE_ATTR_NAME_STATE;
        }
        break;
      case UNQUOTED_VALUE_STATE:
        if (ch === '>') {
          return i;
        }
        if (WHITESPACE_CHAR.test(ch)) {
          state = BEFORE_ATTR_NAME_STATE;
        }
        break;
    }
  }
  return -1;
}

function findTemplateClose(
  html: string,
  from: number,
  quotes: QuoteBounds,
): number {
  let depth = 1;
  let i = from;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      return -1;
    }
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end === -1) {
        return -1;
      }
      i = end + 3;
      continue;
    }
    if (!isMarkupStart(html, lt + 1)) {
      i = lt + 1;
      continue;
    }
    let gt = findTagEnd(html, lt + 1, quotes);
    if (gt === -1) {
      gt = html.indexOf('>', lt + 1);
      if (gt === -1) {
        return -1;
      }
    }
    const tag = readTag(html.slice(lt + 1, gt));
    if (tag.name === 'template') {
      if (tag.closing) {
        depth--;
        if (depth === 0) {
          return gt + 1;
        }
      } else {
        depth++;
      }
    }
    i = gt + 1;
  }
  return -1;
}

function htmlToText(html: string): string {
  const pieces: string[] = [];
  const inlineStacks = new Map<string, boolean[]>();
  const quotes: QuoteBounds = {
    double: html.lastIndexOf('"'),
    single: html.lastIndexOf("'"),
  };
  let i = 0;
  let inHead = false;
  let templatesEnabled = true;

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      const rest = html.slice(i);
      if (!inHead) {
        pieces.push(rest);
      } else if (NON_WHITESPACE.test(rest)) {
        inHead = false;
        pieces.push(rest);
      }
      break;
    }
    if (lt > i) {
      const text = html.slice(i, lt);
      if (!inHead) {
        pieces.push(text);
      } else if (NON_WHITESPACE.test(text)) {
        inHead = false;
        pieces.push(text);
      }
      i = lt;
    }

    if (html.startsWith('<!--', i)) {
      if (!inHead) {
        pieces.push(' ');
      }
      const end = html.indexOf('-->', i + 4);
      if (end === -1) {
        break;
      }
      i = end + 3;
      continue;
    }

    if (!isMarkupStart(html, i + 1)) {
      inHead = false;
      pieces.push('<');
      i++;
      continue;
    }

    let gt = findTagEnd(html, i + 1, quotes);
    if (gt === -1) {
      gt = html.indexOf('>', i + 1);
    }
    if (gt === -1) {
      const rest = html.slice(i);
      if (!inHead) {
        pieces.push(rest);
      } else if (NON_WHITESPACE.test(rest)) {
        inHead = false;
        pieces.push(rest);
      }
      break;
    }

    const raw = html.slice(i + 1, gt);
    const tag = readTag(raw);
    i = gt + 1;

    if (tag.name === '') {
      if (!inHead) {
        pieces.push(' ');
      }
      continue;
    }

    if (inHead) {
      if (tag.closing && tag.name === 'head') {
        inHead = false;
        continue;
      }
      if (!tag.closing && HEAD_TAG_NAMES.has(tag.name)) {
        if (tag.name === 'template') {
          if (templatesEnabled) {
            const closeEnd = findTemplateClose(html, i, quotes);
            if (closeEnd === -1) {
              templatesEnabled = false;
            } else {
              i = closeEnd;
            }
          }
        } else if (
          tag.name === 'style' ||
          tag.name === 'script' ||
          tag.name === 'title'
        ) {
          const closeEnd = findClosingTag(html, tag.name, i);
          if (closeEnd === -1) {
            i = html.length;
            break;
          }
          i = closeEnd;
        }
        continue;
      }
      if (tag.closing && HEAD_TAG_NAMES.has(tag.name)) {
        continue;
      }
      inHead = false;
    }

    if (!tag.closing && tag.name === 'head') {
      inHead = true;
      pieces.push(' ');
      continue;
    }

    if (!tag.closing && (tag.name === 'style' || tag.name === 'script')) {
      pieces.push(' ');
      const closeEnd = findClosingTag(html, tag.name, i);
      if (closeEnd === -1) {
        break;
      }
      i = closeEnd;
      continue;
    }

    if (tag.name === 'br' && !tag.closing) {
      pieces.push('\n');
      continue;
    }
    if (BLOCK_TAG_NAMES.has(tag.name)) {
      pieces.push('\n');
      continue;
    }
    if (CELL_TAG_NAMES.has(tag.name)) {
      pieces.push(' ');
      continue;
    }
    if (INLINE_TAG_NAMES.has(tag.name)) {
      if (tag.closing) {
        const stack = inlineStacks.get(tag.name);
        if (stack?.pop() === true) {
          pieces.push('\n');
        }
      } else {
        const block = hasBlockDisplayStyle(raw, tag.nameEnd);
        let stack = inlineStacks.get(tag.name);
        if (stack === undefined) {
          stack = [];
          inlineStacks.set(tag.name, stack);
        }
        stack.push(block);
        if (block) {
          pieces.push('\n');
        }
      }
      continue;
    }
    pieces.push(' ');
  }

  const withBreaks = pieces.join('');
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

function angleAddressOf(value: string): string | null {
  let i = 0;
  while (i < value.length) {
    if (value.charCodeAt(i) !== 60) {
      i++;
      continue;
    }
    const start = i + 1;
    if (start >= value.length) {
      return null;
    }
    const next = value.charCodeAt(start);
    if (next === 60 || next === 62) {
      i = start;
      continue;
    }
    let end = start;
    while (end < value.length) {
      const code = value.charCodeAt(end);
      if (code === 62) {
        return value.slice(start, end);
      }
      if (code === 60) {
        break;
      }
      end++;
    }
    if (end >= value.length) {
      return null;
    }
    i = end;
  }
  return null;
}

function domainOf(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  let address = value.trim();
  if (address === '') {
    return null;
  }

  const angle = angleAddressOf(address);
  if (angle !== null) {
    address = angle.trim();
  }

  const at = address.lastIndexOf('@');
  if (at <= 0 || at === address.length - 1) {
    return null;
  }

  let domain = address.slice(at + 1).trim().toLowerCase();
  let end = domain.length;
  while (end > 0) {
    const code = domain.charCodeAt(end - 1);
    if (
      code === 41 ||
      code === 46 ||
      code === 44 ||
      code === 59 ||
      code === 58 ||
      code === 62
    ) {
      end--;
    } else {
      break;
    }
  }
  if (end !== domain.length) {
    domain = domain.slice(0, end);
  }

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
  const plainText = typeof email.text === 'string' ? email.text : undefined;
  const fullText =
    plainText !== undefined && plainText.trim() !== '' ? plainText : htmlText;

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

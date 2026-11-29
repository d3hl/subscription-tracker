import { runInNewContext } from 'node:vm';

import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSessionStore } from '../../src/auth/sessions.js';
import { openDb } from '../../src/db/open.js';
import { type Repo, createRepo } from '../../src/db/repo.js';
import type { SubscriptionInput } from '../../src/db/repo.js';
import { createApp } from '../../src/web/app.js';
import { clientScript } from '../../src/web/client.js';

const PUBLIC_URL = 'http://127.0.0.1:4317';
const PASSWORD = 'test password 123';

function input(overrides: Partial<SubscriptionInput> = {}): SubscriptionInput {
  return {
    name: 'Streamly',
    priceCents: 1599,
    cycle: 'monthly',
    nextDate: '2026-12-10',
    autoRenews: true,
    reminderDays: 3,
    category: 'Streaming',
    notes: null,
    ...overrides,
  };
}

function mockupRows(): SubscriptionInput[] {
  return [
    input({
      name: 'Netflix',
      priceCents: 1998,
      category: 'Streaming',
      nextDate: '2026-12-01',
      reminderDays: 7,
    }),
    input({
      name: 'Spotify',
      priceCents: 998,
      category: 'Music',
      nextDate: '2026-12-03',
      reminderDays: 7,
    }),
    input({
      name: 'iCloud+',
      priceCents: 598,
      category: 'Cloud',
      nextDate: '2026-12-05',
      reminderDays: 7,
    }),
    input({
      name: 'Headspace',
      priceCents: 1598,
      category: 'Wellness',
      nextDate: '2026-12-08',
      reminderDays: 7,
      status: 'trial',
    }),
    input({
      name: 'The Straits Times',
      priceCents: 1198,
      category: 'News',
      nextDate: '2026-12-15',
      reminderDays: 7,
    }),
    input({
      name: 'Disney+',
      priceCents: 13998,
      cycle: 'yearly',
      category: 'Streaming',
      nextDate: '2026-12-20',
      reminderDays: 7,
    }),
    input({
      name: 'Microsoft 365',
      priceCents: 13900,
      cycle: 'yearly',
      category: 'Productivity',
      nextDate: '2027-03-15',
      reminderDays: 7,
    }),
    input({
      name: 'Google One',
      priceCents: 3597,
      cycle: 'quarterly',
      category: 'Cloud',
      nextDate: '2026-10-20',
      reminderDays: 7,
      status: 'paused',
      resumeDate: '2027-01-12',
    }),
    input({
      name: 'YouTube Premium',
      priceCents: 1598,
      category: 'Streaming',
      nextDate: '2026-12-10',
      reminderDays: 7,
      autoRenews: false,
      status: 'cancelled',
    }),
  ];
}

interface FakeRow {
  hidden: boolean;
  classList: {
    contains(name: string): boolean;
    add(name: string): void;
    remove(name: string): void;
  };
  getAttribute(name: string): string | null;
}

function fakeRow(
  attrs: Record<string, string>,
  inactive = false,
): FakeRow {
  const classes = new Set<string>(['row']);
  if (inactive) {
    classes.add('inactive');
  }
  return {
    hidden: false,
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => {
        classes.add(name);
      },
      remove: (name) => {
        classes.delete(name);
      },
    },
    getAttribute: (name) => attrs[name] ?? null,
  };
}

function runClientScript(rows: FakeRow[]) {
  const listeners: Record<string, () => void> = {};
  const search = {
    value: '',
    addEventListener: (type: string, handler: () => void) => {
      listeners[type] = handler;
    },
  };
  const chip = { category: 'all' };
  const activeChip = {
    getAttribute: (name: string) =>
      name === 'data-category' ? chip.category : null,
  };
  const list = {
    children: rows,
    appendChild: () => undefined,
  };
  const document = {
    readyState: 'complete',
    documentElement: {
      getAttribute: () => null,
      setAttribute: () => undefined,
    },
    querySelector: (selector: string) => {
      if (selector === '[data-rows]') {
        return list;
      }
      if (selector === '[data-control="search"]') {
        return search;
      }
      if (selector === '.chip.active') {
        return activeChip;
      }
      return null;
    },
    querySelectorAll: () => [],
  };
  const store = new Map<string, string>();
  const window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
    matchMedia: () => ({ matches: false }),
  };

  runInNewContext(clientScript, { window, document });

  return {
    filter: () => {
      listeners.input?.();
    },
    search,
    chip,
  };
}

function rowsOf(body: string): string[] {
  const listStart = body.indexOf('data-rows');
  const listEnd = body.indexOf('</ul>', listStart);
  const list = body.slice(listStart, listEnd);
  return list.split('<li').slice(1);
}

function rowFor(body: string, name: string): string {
  const row = rowsOf(body).find((candidate) =>
    candidate.includes(`data-name="${name}"`),
  );
  if (row === undefined) {
    throw new Error(`row ${name} not found`);
  }
  return row;
}

let db: Database.Database;
let repo: Repo;
let now: () => Date;
let app: ReturnType<typeof createApp>;
let cookie: string;

beforeEach(async () => {
  db = openDb(':memory:');
  repo = createRepo(db);
  repo.saveSettings({ currencySymbol: 'S$', defaultReminderDays: 3 });
  now = () => new Date(2026, 10, 29, 10, 0);
  const sessions = createSessionStore(db);
  sessions.setPassword(PASSWORD, now());
  app = createApp({ repo, now, sessions, publicUrl: PUBLIC_URL });

  const login = await app.request('/login', {
    method: 'POST',
    headers: { Origin: PUBLIC_URL },
    body: new URLSearchParams({ password: PASSWORD }),
  });
  const header = login.headers.get('set-cookie') ?? '';
  const match = /subtrack_session=([^;]+)/.exec(header);
  if (match === null) {
    throw new Error('login did not set a session cookie');
  }
  cookie = match[1] ?? '';
});

afterEach(() => {
  db.close();
});

function get(path: string): Promise<Response> {
  return app.request(path, {
    headers: { Cookie: `subtrack_session=${cookie}` },
  });
}

describe('dashboard', () => {
  it('cards: renders the four stat cards and the trial count', async () => {
    for (const row of mockupRows()) {
      repo.create(row);
    }

    const body = await (await get('/')).text();

    expect(body).toMatch(/monthly spend/i);
    expect(body).toMatch(/\bactive\b/i);
    expect(body).toMatch(/due in 7 days/i);
    expect(body).toMatch(/\bstopped\b/i);
    expect(body).toContain('Includes 1 trial');
  });

  it('renew_badge: an active row inside its reminder window shows the days left', async () => {
    repo.create(
      input({ name: 'Netflix', nextDate: '2026-12-01', reminderDays: 7 }),
    );

    const body = await (await get('/')).text();

    expect(rowFor(body, 'Netflix')).toContain('Renews in 2 days');
  });

  it('stopped_last: stopped rows come after every other row and show a struck price', async () => {
    repo.create(input({ name: 'Active', nextDate: '2026-12-20' }));
    repo.create(
      input({
        name: 'Gone',
        nextDate: '2026-12-01',
        priceCents: 1598,
        status: 'cancelled',
      }),
    );

    const body = await (await get('/')).text();
    const rows = rowsOf(body);
    const stoppedIndex = rows.findIndex((row) =>
      row.includes('data-name="Gone"'),
    );
    const activeIndex = rows.findIndex((row) =>
      row.includes('data-name="Active"'),
    );

    expect(stoppedIndex).toBeGreaterThan(activeIndex);
    expect(rows[stoppedIndex]).toContain('<s');
    expect(rows[stoppedIndex]).toMatch(/<s[^>]*>[^<]*S\$15\.98/);
  });

  it('yearly_row: a yearly plan shows its monthly equivalent', async () => {
    repo.create(
      input({
        name: 'Microsoft 365',
        priceCents: 13900,
        cycle: 'yearly',
      }),
    );

    const body = await (await get('/')).text();

    expect(rowFor(body, 'Microsoft 365')).toContain('S$11.58 / mo');
  });

  it('escape_name: a name with markup never appears raw and its data-name is escaped', async () => {
    repo.create(input({ name: '<b>"x"</b>' }));

    const body = await (await get('/')).text();
    const match = /data-name="([^"]*)"/.exec(body);

    expect(body).not.toContain('<b>"x"</b>');
    expect(match).not.toBeNull();
    expect(match?.[1]).toContain('&lt;b&gt;');
    expect(match?.[1]).toContain('&lt;/b&gt;');
    expect(match?.[1]).not.toContain('<b>');
  });

  it('row_menu: each row has a details menu with edit, pause or resume, cancel and delete', async () => {
    repo.create(input({ name: 'Active' }));
    repo.create(input({ name: 'Paused', status: 'paused' }));

    const body = await (await get('/')).text();
    const active = rowFor(body, 'Active');
    const paused = rowFor(body, 'Paused');

    expect(active).toContain('<details');
    expect(active).toContain('Edit');
    expect(active).toContain('href="/1/edit"');
    expect(active).toContain('action="/1/pause"');
    expect(active).toContain('Pause');
    expect(active).toContain('action="/1/cancel"');
    expect(active).toContain('Cancel');
    expect(active).toContain('>Delete</a>');

    expect(paused).toContain('action="/2/resume"');
    expect(paused).toContain('Resume');
    expect(paused).not.toContain('action="/2/pause"');
  });

  it('no_js: controls start hidden and rows come in next-renewal order with stopped rows last', async () => {
    repo.create(input({ name: 'Later', nextDate: '2026-12-20' }));
    repo.create(
      input({
        name: 'Stopped',
        nextDate: '2026-12-01',
        status: 'cancelled',
      }),
    );
    repo.create(input({ name: 'Soon', nextDate: '2026-12-05' }));
    repo.create(input({ name: 'Same B', nextDate: '2026-12-08' }));
    repo.create(input({ name: 'Same A', nextDate: '2026-12-08' }));

    const body = await (await get('/')).text();

    expect(body).toMatch(/data-control="search"[^>]*hidden/);
    expect(body).toMatch(/data-control="status"[^>]*hidden/);
    expect(body).toMatch(/data-control="sort"[^>]*hidden/);
    expect(body).toMatch(/data-control="chips"[^>]*hidden/);
    expect(body).toMatch(/data-control="period"[^>]*hidden/);
    expect(body).toMatch(/data-control="theme"[^>]*hidden/);

    const names = rowsOf(body).map(
      (row) => /data-name="([^"]*)"/.exec(row)?.[1] ?? '',
    );
    expect(names).toEqual(['Soon', 'Same A', 'Same B', 'Later', 'Stopped']);
  });

  it('search_category_attr: rows keep the original category for search while the chips group them', async () => {
    for (const row of mockupRows()) {
      repo.create(row);
    }
    repo.create(input({ name: 'Unfiled', category: null }));

    const body = await (await get('/')).text();

    const spotify = rowFor(body, 'Spotify');
    expect(spotify).toContain('data-category="Other"');
    expect(spotify).toContain('data-search-category="Music"');

    const icloud = rowFor(body, 'iCloud+');
    expect(icloud).toContain('data-category="Other"');
    expect(icloud).toContain('data-search-category="Cloud"');

    expect(rowFor(body, 'Netflix')).toContain('data-category="Streaming"');
    expect(rowFor(body, 'Unfiled')).toContain('data-search-category=""');
  });

  it('search_script: searching the original category works and the Other chip still groups', () => {
    const spotify = fakeRow({
      'data-name': 'Spotify',
      'data-status': 'active',
      'data-category': 'Other',
      'data-search-category': 'Music',
    });
    const icloud = fakeRow({
      'data-name': 'iCloud+',
      'data-status': 'active',
      'data-category': 'Other',
      'data-search-category': 'Cloud',
    });
    const netflix = fakeRow({
      'data-name': 'Netflix',
      'data-status': 'active',
      'data-category': 'Streaming',
      'data-search-category': 'Streaming',
    });
    const controls = runClientScript([netflix, spotify, icloud]);

    controls.search.value = 'Music';
    controls.filter();
    expect(spotify.hidden).toBe(false);
    expect(netflix.hidden).toBe(true);
    expect(icloud.hidden).toBe(true);

    controls.search.value = 'mUsIc';
    controls.filter();
    expect(spotify.hidden).toBe(false);
    expect(netflix.hidden).toBe(true);

    controls.search.value = '';
    controls.chip.category = 'Other';
    controls.filter();
    expect(spotify.hidden).toBe(false);
    expect(icloud.hidden).toBe(false);
    expect(netflix.hidden).toBe(true);
  });

  it('app_js: the browser script is served to everyone and parses', async () => {
    const response = await app.request('/app.js');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^text\/javascript/);
    const body = await response.text();
    expect(() => new Function(body)).not.toThrow();
    expect(body).toContain('subtrack.theme');
    expect(body).toContain('subtrack.period');
  });

  it('status_badges: active renewals are success, cancelled danger and paused plain', async () => {
    repo.create(input({ name: 'Later', nextDate: '2026-12-20', reminderDays: 3 }));
    repo.create(input({ name: 'Gone', status: 'cancelled' }));
    repo.create(
      input({ name: 'On hold', status: 'paused', resumeDate: '2027-01-12' }),
    );

    const body = await (await get('/')).text();

    expect(rowFor(body, 'Later')).toMatch(/class="badge success"/);
    expect(rowFor(body, 'Gone')).toMatch(/class="badge danger"/);
    expect(rowFor(body, 'On hold')).toMatch(/class="badge"/);
    expect(rowFor(body, 'On hold')).not.toMatch(
      /class="badge (success|danger|warning)"/,
    );
  });

  it('theme_script: the button switches theme without changing its text', () => {
    const attrs: Record<string, string> = {};
    let clickHandler: (() => void) | undefined;
    const button = {
      textContent: 'unchanged',
      setAttribute: (name: string, value: string) => {
        attrs[name] = value;
      },
      addEventListener: (type: string, handler: () => void) => {
        if (type === 'click') {
          clickHandler = handler;
        }
      },
    };
    let theme: string | null = null;
    const document = {
      readyState: 'complete',
      documentElement: {
        getAttribute: (name: string) =>
          name === 'data-theme' ? theme : null,
        setAttribute: (name: string, value: string) => {
          if (name === 'data-theme') {
            theme = value;
          }
        },
      },
      querySelector: (selector: string) =>
        selector === '[data-theme-toggle]' ? button : null,
      querySelectorAll: () => [],
    };
    const store = new Map<string, string>();
    const window = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
      matchMedia: () => ({ matches: false }),
    };

    runInNewContext(clientScript, { window, document });

    expect(button.textContent).toBe('unchanged');
    expect(attrs['aria-label']).toBe('Switch to dark theme');

    clickHandler?.();

    expect(theme).toBe('dark');
    expect(attrs['aria-label']).toBe('Switch to light theme');
    expect(button.textContent).toBe('unchanged');
  });
});

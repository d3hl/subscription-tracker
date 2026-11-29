import { runInNewContext } from 'node:vm';

import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSessionStore } from '../../src/auth/sessions.js';
import { openDb } from '../../src/db/open.js';
import { type Repo, createRepo } from '../../src/db/repo.js';
import type { SubscriptionInput } from '../../src/db/repo.js';
import { createApp } from '../../src/web/app.js';
import { clientScript } from '../../src/web/client.js';
import { css } from '../../src/web/style.css.js';

const PUBLIC_URL = 'http://127.0.0.1:4317';
const PASSWORD = 'test password 123';

const VALID_FIELDS: Record<string, string> = {
  name: 'Streamly',
  price: '15.99',
  cycle: 'monthly',
  nextDate: '2026-12-10',
  reminderDays: '3',
  autoRenews: 'on',
};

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

let db: Database.Database;
let repo: Repo;
let now: () => Date;
let app: ReturnType<typeof createApp>;
let cookie: string;

beforeEach(async () => {
  db = openDb(':memory:');
  repo = createRepo(db);
  now = () => new Date(2026, 11, 1, 10, 0);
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

function post(path: string, fields: Record<string, string>): Promise<Response> {
  return app.request(path, {
    method: 'POST',
    headers: {
      Cookie: `subtrack_session=${cookie}`,
      Origin: PUBLIC_URL,
    },
    body: new URLSearchParams(fields),
  });
}

async function html(response: Response): Promise<string> {
  return response.text();
}

describe('web app', () => {
  it('create_redirects: a valid POST /new redirects to a dashboard showing the new subscription', async () => {
    const created = await post('/new', VALID_FIELDS);

    expect(created.status).toBe(302);
    expect(created.headers.get('location')).toBe('/');

    const dashboard = await get('/');
    expect(dashboard.status).toBe(200);
    const body = await html(dashboard);
    expect(body).toContain('Streamly');
    expect(body).toContain('$15.99');
  });

  it('create_invalid: a price of 0 re-renders the form with the error and entered values', async () => {
    const response = await post('/new', { ...VALID_FIELDS, price: '0' });

    expect(response.status).toBe(400);
    const body = await html(response);
    expect(body).toContain('Enter a price above 0, like 9.99');
    expect(body).toContain('value="Streamly"');
    expect(repo.list()).toEqual([]);
  });

  it('cancel: POST /:id/cancel cancels the subscription and removes it from the total', async () => {
    await post('/new', VALID_FIELDS);

    const cancelled = await post('/1/cancel', {});
    expect(cancelled.status).toBe(302);
    expect(cancelled.headers.get('location')).toBe('/');
    expect(repo.get(1)?.status).toBe('cancelled');

    const dashboard = await html(await get('/'));
    expect(dashboard).toContain('$0.00');
  });

  it('reactivate: POST /:id/edit with status active and a new date reactivates the subscription', async () => {
    await post('/new', VALID_FIELDS);
    await post('/1/cancel', {});

    const response = await post('/1/edit', {
      ...VALID_FIELDS,
      status: 'active',
      nextDate: '2026-12-20',
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(repo.get(1)?.status).toBe('active');
    expect(repo.get(1)?.nextDate).toBe('2026-12-20');
  });

  it('edit_invalid_keeps_unchecked: an invalid edit re-renders only the submitted checkbox', async () => {
    const created = await post('/new', VALID_FIELDS);
    expect(created.status).toBe(302);
    expect(repo.get(1)?.autoRenews).toBe(true);

    const unchecked: Record<string, string> = {
      name: 'Streamly',
      price: '15.99',
      cycle: 'monthly',
      nextDate: '2026-12-10',
      reminderDays: '3',
    };

    const invalid = await post('/1/edit', { ...unchecked, price: '0' });
    expect(invalid.status).toBe(400);
    const body = await html(invalid);
    const checkbox = /<input[^>]*name="autoRenews"[^>]*>/.exec(body);
    expect(checkbox).not.toBeNull();
    expect(checkbox?.[0]).not.toContain('checked');

    const valid = await post('/1/edit', unchecked);
    expect(valid.status).toBe(302);
    expect(repo.get(1)?.autoRenews).toBe(false);
  });

  it('edit_unknown: unknown ids return 404 for GET and POST', async () => {
    expect((await get('/999/edit')).status).toBe(404);
    expect((await post('/999/edit', VALID_FIELDS)).status).toBe(404);
    expect((await post('/999/cancel', {})).status).toBe(404);
  });

  it('delete: POST /:id/delete removes the subscription and the edit page confirms first', async () => {
    await post('/new', VALID_FIELDS);

    const edit = await html(await get('/1/edit'));
    expect(edit).toContain('confirm(');

    const response = await post('/1/delete', {});
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(repo.get(1)).toBeUndefined();
  });

  it('settings: a valid currency symbol is shown on the dashboard', async () => {
    await post('/new', VALID_FIELDS);

    const response = await post('/settings', {
      currencySymbol: '\u20ac',
      defaultReminderDays: '5',
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(repo.getSettings()).toEqual({
      currencySymbol: '\u20ac',
      defaultReminderDays: 5,
    });
    expect(await html(await get('/'))).toContain('\u20ac15.99');
  });

  it('settings: rejects an empty or too-long currency symbol and leaves settings unchanged', async () => {
    expect(
      (
        await post('/settings', {
          currencySymbol: '',
          defaultReminderDays: '5',
        })
      ).status,
    ).toBe(400);
    expect(repo.getSettings().currencySymbol).toBe('$');

    expect(
      (
        await post('/settings', {
          currencySymbol: 'EURO',
          defaultReminderDays: '5',
        })
      ).status,
    ).toBe(400);
    expect(repo.getSettings().currencySymbol).toBe('$');
  });

  it('settings: rejects reminder days outside 0..365', async () => {
    const response = await post('/settings', {
      currencySymbol: '$',
      defaultReminderDays: '400',
    });

    expect(response.status).toBe(400);
    expect(repo.getSettings().defaultReminderDays).toBe(3);
  });

  it('escaping: user text is HTML-escaped on the dashboard', async () => {
    await post('/new', { ...VALID_FIELDS, name: '<b>Bad</b>' });

    const body = await html(await get('/'));
    expect(body).toContain('&lt;b&gt;Bad&lt;/b&gt;');
    expect(body).not.toContain('<b>Bad</b>');
  });

  it('style_dark: every page has the shared style with dark mode support', async () => {
    for (const path of ['/', '/new', '/settings']) {
      const body = await html(await get(path));
      expect(body).toContain('<style>');
      expect(body).toContain('prefers-color-scheme: dark');
    }
  });

  it('warning_marker: only upcoming subscriptions inside their reminder window are marked', async () => {
    repo.create(input({ name: 'Soon', nextDate: '2026-12-03', reminderDays: 3 }));
    repo.create(input({ name: 'Later', nextDate: '2026-12-20', reminderDays: 3 }));

    const body = await html(await get('/'));
    const listStart = body.indexOf('data-rows');
    const list = body.slice(listStart, body.indexOf('</ul>', listStart));
    expect((list.match(/Renews in/g) ?? []).length).toBe(1);
  });

  it('inactive_rows: cancelled and expired rows are greyed and show their status', async () => {
    repo.create(input({ name: 'Newsly', status: 'cancelled' }));
    repo.create(input({ name: 'Cloudbox', status: 'expired' }));

    const body = await html(await get('/'));
    const rows = body.split('<li');
    const cancelledRow = rows.find((row) =>
      row.includes('data-name="Newsly"'),
    );
    const expiredRow = rows.find((row) =>
      row.includes('data-name="Cloudbox"'),
    );

    expect(cancelledRow).toMatch(/class="[^"]*inactive/);
    expect(cancelledRow?.toLowerCase()).toContain('cancelled');
    expect(expiredRow).toMatch(/class="[^"]*inactive/);
    expect(expiredRow?.toLowerCase()).toContain('expired');
  });

  it('pause: POST /:id/pause pauses an active subscription', async () => {
    await post('/new', VALID_FIELDS);

    const response = await post('/1/pause', {});

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(repo.get(1)?.status).toBe('paused');
    expect(repo.get(1)?.resumeDate).toBeNull();
  });

  it('pause_trial: a trial can be paused', async () => {
    repo.create(input({ status: 'trial' }));

    const response = await post('/1/pause', {});

    expect(response.status).toBe(302);
    expect(repo.get(1)?.status).toBe('paused');
  });

  it('resume_active_conflict: POST /:id/resume rejects an active subscription', async () => {
    repo.create(input());

    const response = await post('/1/resume', {});

    expect(response.status).toBe(409);
    expect(repo.get(1)?.status).toBe('active');
  });

  it('pause_cancelled_conflict: POST /:id/pause rejects a cancelled subscription', async () => {
    repo.create(input({ status: 'cancelled' }));

    const response = await post('/1/pause', {});

    expect(response.status).toBe(409);
    expect(repo.get(1)?.status).toBe('cancelled');
  });

  it('resume_expires: resuming a non-renewing plan with a past date expires it', async () => {
    repo.create(
      input({
        status: 'paused',
        autoRenews: false,
        nextDate: '2026-10-05',
        resumeDate: null,
      }),
    );

    const response = await post('/1/resume', {});

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(repo.get(1)?.status).toBe('expired');
  });

  it('edit_resume_rule: setting Active without a new date resumes with today', async () => {
    repo.create(
      input({ status: 'paused', nextDate: '2026-10-05', resumeDate: null }),
    );

    const response = await post('/1/edit', {
      ...VALID_FIELDS,
      nextDate: '2026-10-05',
      status: 'active',
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');
    expect(repo.get(1)?.status).toBe('active');
    expect(repo.get(1)?.nextDate).toBe('2026-12-05');
    expect(repo.get(1)?.resumeDate).toBeNull();
    expect(repo.get(1)?.anchorDay).toBe(5);
  });
});

function ariaIds(tag: string): string[] {
  const match = /aria-describedby="([^"]*)"/.exec(tag);
  return match?.[1]?.split(' ') ?? [];
}

interface ResumeHooks {
  status: { value: string; addEventListener: (type: string, fn: () => void) => void };
  field: { hidden: boolean };
  change: () => void;
}

function runResumeScript(withHooks: boolean): ResumeHooks {
  const listeners: Record<string, () => void> = {};
  const status = {
    value: 'active',
    addEventListener: (type: string, handler: () => void) => {
      listeners[type] = handler;
    },
  };
  const field = { hidden: false };
  const document = {
    readyState: 'complete',
    documentElement: {
      getAttribute: () => null,
      setAttribute: () => undefined,
    },
    querySelector: (selector: string) => {
      if (!withHooks) {
        return null;
      }
      if (selector === '[data-resume-status]') {
        return status;
      }
      if (selector === '[data-resume-field]') {
        return field;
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
    status,
    field,
    change: () => {
      listeners.change?.();
    },
  };
}

describe('restyled pages', () => {
  it('card_and_tokens: add, edit and settings render inside a card with the token stylesheet', async () => {
    await post('/new', VALID_FIELDS);

    for (const path of ['/new', '/1/edit', '/settings']) {
      const body = await html(await get(path));
      expect(body).toContain('class="card"');
      expect(body).toContain('--color-accent');
      expect(body).toContain('prefers-color-scheme: dark');
      expect(body).toContain('[data-theme="dark"]');
    }
  });

  it('page_header: add, edit and settings carry the page title and a hidden theme button', async () => {
    await post('/new', VALID_FIELDS);

    const pages = [
      ['/new', 'Add subscription'],
      ['/1/edit', 'Edit subscription'],
      ['/settings', 'Settings'],
    ] as const;

    for (const [path, title] of pages) {
      const body = await html(await get(path));
      expect(body).toContain('class="page-header"');
      expect(body).toContain(`<h1>${title}</h1>`);
      const button = /<button[^>]*data-theme-toggle[^>]*>/.exec(body);
      expect(button).not.toBeNull();
      expect(button?.[0]).toContain('data-control="theme"');
      expect(button?.[0]).toContain('hidden');
    }
  });

  it('price_error_link: the price error is linked from the price input', async () => {
    const response = await post('/new', { ...VALID_FIELDS, price: '0' });
    expect(response.status).toBe(400);
    const body = await html(response);

    const input = /<input[^>]*name="price"[^>]*>/.exec(body);
    expect(input).not.toBeNull();
    expect(input?.[0]).toContain('aria-invalid="true"');
    expect(ariaIds(input?.[0] ?? '')).toContain('price-error');
    expect(body).toMatch(
      /id="price-error"[^>]*>[\s\S]*?Enter a price above 0, like 9\.99/,
    );
  });

  it('settings_error_link: settings errors are linked from their inputs', async () => {
    const symbol = await post('/settings', {
      currencySymbol: '',
      defaultReminderDays: '5',
    });
    expect(symbol.status).toBe(400);
    const symbolBody = await html(symbol);
    const symbolInput = /<input[^>]*name="currencySymbol"[^>]*>/.exec(
      symbolBody,
    );
    expect(symbolInput).not.toBeNull();
    expect(symbolInput?.[0]).toContain('aria-invalid="true"');
    expect(ariaIds(symbolInput?.[0] ?? '')).toContain('currencySymbol-error');
    expect(symbolBody).toMatch(
      /id="currencySymbol-error"[^>]*>[\s\S]*?Enter 1 to 3 characters for the currency symbol/,
    );

    const days = await post('/settings', {
      currencySymbol: '$',
      defaultReminderDays: '400',
    });
    expect(days.status).toBe(400);
    const daysBody = await html(days);
    const daysInput = /<input[^>]*name="defaultReminderDays"[^>]*>/.exec(
      daysBody,
    );
    expect(daysInput).not.toBeNull();
    expect(daysInput?.[0]).toContain('aria-invalid="true"');
    expect(ariaIds(daysInput?.[0] ?? '')).toContain(
      'defaultReminderDays-error',
    );
    expect(daysBody).toMatch(
      /id="defaultReminderDays-error"[^>]*>[\s\S]*?Enter reminder days between 0 and 365/,
    );
  });

  it('no_error_no_invalid: a fresh form marks no input invalid', async () => {
    const body = await html(await get('/new'));

    expect(body).not.toMatch(/<input[^>]*aria-invalid/);
  });

  it('resume_hint: the Resume on field explains itself and is not hidden by the server', async () => {
    const body = await html(await get('/new'));

    const input = /<input[^>]*name="resumeDate"[^>]*>/.exec(body);
    expect(input).not.toBeNull();
    expect(ariaIds(input?.[0] ?? '')).toContain('resumeDate-hint');
    expect(body).toMatch(
      /id="resumeDate-hint"[^>]*>Only for paused subscriptions/,
    );

    const field = /<[^>]*data-resume-field[^>]*>/.exec(body);
    expect(field).not.toBeNull();
    expect(field?.[0]).not.toContain('hidden');
  });

  it('edit_actions: edit keeps the confirm prompt and the action routes', async () => {
    await post('/new', VALID_FIELDS);

    const before = await html(await get('/1/edit'));
    expect(before).toContain('confirm(');
    expect(before).toContain('action="/1/pause"');
    expect(before).toContain('action="/1/cancel"');

    await post('/1/pause', {});
    const after = await html(await get('/1/edit'));
    expect(after).toContain('action="/1/resume"');
  });

  it('resume_toggle_script: the browser hides Resume on unless the status is paused', () => {
    const hooks = runResumeScript(true);

    expect(hooks.field.hidden).toBe(true);

    hooks.status.value = 'paused';
    hooks.change();
    expect(hooks.field.hidden).toBe(false);

    hooks.status.value = 'cancelled';
    hooks.change();
    expect(hooks.field.hidden).toBe(true);
  });

  it('resume_toggle_absent: the browser script is a no-op without the form hooks', () => {
    expect(() => runResumeScript(false)).not.toThrow();
  });
});

function cssBlock(cssText: string, start: string): string {
  const from = cssText.indexOf(start);
  if (from < 0) {
    throw new Error(`missing block ${start}`);
  }
  const lines = cssText.slice(from + start.length).split('\n');
  const end = lines.findIndex((line) => line === '}');
  if (end < 0) {
    throw new Error(`unterminated block ${start}`);
  }
  return lines.slice(0, end).join('\n');
}

function tokenValue(blockText: string, name: string): string {
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(blockText);
  if (match === null) {
    throw new Error(`missing token ${name}`);
  }
  return (match[1] ?? '').trim();
}

function luminanceChannel(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const value = hex.replace('#', '');
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return (
    0.2126 * luminanceChannel(red) +
    0.7152 * luminanceChannel(green) +
    0.0722 * luminanceChannel(blue)
  );
}

function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

const DARK_DECLARATIONS = [
  '--color-bg: #131512',
  '--color-surface: #1b1e1a',
  '--color-surface-alt: #242822',
  '--color-border: #343a31',
  '--color-input-border: #6c7366',
  '--color-accent: #5cc4a6',
  '--color-on-accent: #131512',
  '--color-warning-bg: #3a2b12',
  '--color-success-bg: #1b3a31',
  '--color-danger-bg: #3d1b18',
  '--cat-0: #5cc4a6',
  '--cat-1: #f1b24a',
  '--cat-2: #8cbde0',
  '--cat-3: #c98bbb',
  '--cat-4: #5e6458',
];

const CATEGORY_DECLARATIONS = [
  '--cat-0: #5cc4a6',
  '--cat-1: #f1b24a',
  '--cat-2: #8cbde0',
  '--cat-3: #c98bbb',
  '--cat-4: #5e6458',
];

describe('site header and theme', () => {
  it('single_header: every page has one header, no nav and one logout form', async () => {
    await post('/new', VALID_FIELDS);

    for (const path of ['/', '/new', '/1/edit', '/settings']) {
      const body = await html(await get(path));

      expect(body).not.toContain('<nav');
      expect(body).not.toContain('Add new');
      expect((body.match(/class="page-header"/g) ?? []).length).toBe(1);
      expect((body.match(/action="\/logout"/g) ?? []).length).toBe(1);

      const settings = /<a[^>]*href="\/settings"[^>]*>[\s\S]*?<\/a>/.exec(body);
      expect(settings).not.toBeNull();
      expect(settings?.[0]).toContain('aria-label="Settings"');
      expect(settings?.[0]).toContain('<svg');

      const backCount = (body.match(/Back to dashboard/g) ?? []).length;
      expect(backCount).toBe(path === '/' ? 0 : 1);
    }
  });

  it('dashboard_order: the header controls appear in the mock-up order', async () => {
    const body = await html(await get('/'));

    const markers = [
      'data-control="period"',
      'data-theme-toggle',
      'href="/new"',
      'href="/settings"',
      'action="/logout"',
    ];
    const indexes = markers.map((marker) => body.indexOf(marker));

    for (const index of indexes) {
      expect(index).toBeGreaterThanOrEqual(0);
    }
    for (let position = 1; position < indexes.length; position += 1) {
      expect(indexes[position]).toBeGreaterThan(indexes[position - 1] ?? -1);
    }
    expect((body.match(/href="\/new"/g) ?? []).length).toBe(1);
  });

  it('button_classes: primary, secondary and danger share one button system', async () => {
    await post('/new', VALID_FIELDS);

    const dashboard = await html(await get('/'));
    const add = /<a[^>]*href="\/new"[^>]*>/.exec(dashboard)?.[0] ?? '';
    expect(add).toContain('primary');
    const logout = /<button[^>]*>Log out<\/button>/.exec(dashboard)?.[0] ?? '';
    expect(logout).toContain('secondary');

    const edit = await html(await get('/1/edit'));
    const pause = /<button[^>]*>\s*Pause\s*<\/button>/.exec(edit)?.[0] ?? '';
    expect(pause).toContain('secondary');
    const cancelSubscription =
      /<button[^>]*>\s*Cancel subscription\s*<\/button>/.exec(edit)?.[0] ?? '';
    expect(cancelSubscription).toContain('secondary');
    const del = /<button[^>]*>\s*Delete\s*<\/button>/.exec(edit)?.[0] ?? '';
    expect(del).toContain('secondary');
    expect(del).toContain('danger');
    expect(del).toContain('confirm(');

    const addForm =
      /<form method="post" action="\/new">[\s\S]*?<\/form>/.exec(
        await html(await get('/new')),
      )?.[0] ?? '';
    const addSubmit =
      /<button[^>]*type="submit"[^>]*>/.exec(addForm)?.[0] ?? '';
    expect(addSubmit).toContain('primary');

    const settingsForm =
      /<form method="post" action="\/settings">[\s\S]*?<\/form>/.exec(
        await html(await get('/settings')),
      )?.[0] ?? '';
    const settingsSubmit =
      /<button[^>]*type="submit"[^>]*>/.exec(settingsForm)?.[0] ?? '';
    expect(settingsSubmit).toContain('primary');
  });

  it('theme_icon: the theme button holds a hidden moon and sun, never a text glyph', async () => {
    for (const path of ['/', '/new']) {
      const body = await html(await get(path));
      const button =
        /<button[^>]*data-theme-toggle[^>]*>[\s\S]*?<\/button>/.exec(body)?.[0] ??
        '';

      expect(button).toContain('hidden');
      expect(button).toContain('data-control="theme"');
      expect(button).toMatch(/<svg[^>]*class="[^"]*icon-moon/);
      expect(button).toMatch(/<svg[^>]*class="[^"]*icon-sun/);
      for (const glyph of ['\u25d0', '\u2600', '\u263e']) {
        expect(body).not.toContain(glyph);
      }
    }
  });

  it('dark_tokens: both dark theme blocks use the mock-up palette', () => {
    const mediaBlock = cssBlock(css, ':root:not([data-theme]) {');
    const darkBlock = cssBlock(css, ':root[data-theme="dark"] {');

    for (const blockText of [mediaBlock, darkBlock]) {
      for (const declaration of DARK_DECLARATIONS) {
        expect(blockText).toContain(declaration);
      }
    }
  });

  it('light_tokens: the light theme keeps the category colours and a readable teal accent', () => {
    const rootBlock = cssBlock(css, ':root {');
    const lightBlock = cssBlock(css, ':root[data-theme="light"] {');

    for (const blockText of [rootBlock, lightBlock]) {
      for (const declaration of CATEGORY_DECLARATIONS) {
        expect(blockText).toContain(declaration);
      }
      expect(tokenValue(blockText, '--color-accent')).toBe('#1f7f66');
      expect(tokenValue(blockText, '--color-on-accent')).toBe('#ffffff');
      expect(
        contrastRatio(
          tokenValue(blockText, '--color-accent'),
          tokenValue(blockText, '--color-surface'),
        ),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('theme_rules: the stylesheet has the icon, button and no-nav rules', () => {
    for (const selector of [
      '.icon-moon',
      '.icon-sun',
      '.icon-button',
      '.primary',
      '.secondary',
    ]) {
      expect(css).toContain(selector);
    }
    expect(css).not.toMatch(/nav\s*\{/);
  });
});

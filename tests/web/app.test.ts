import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSessionStore } from '../../src/auth/sessions.js';
import { openDb } from '../../src/db/open.js';
import { type Repo, createRepo } from '../../src/db/repo.js';
import type { SubscriptionInput } from '../../src/db/repo.js';
import { createApp } from '../../src/web/app.js';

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

import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSessionStore } from '../../src/auth/sessions.js';
import { createThrottle } from '../../src/auth/throttle.js';
import { openDb } from '../../src/db/open.js';
import { type Repo, createRepo } from '../../src/db/repo.js';
import { createApp } from '../../src/web/app.js';

const PUBLIC = 'http://127.0.0.1:4317';
const PASSWORD = 'correct horse battery';

const VALID_FIELDS: Record<string, string> = {
  name: 'Streamly',
  price: '15.99',
  cycle: 'monthly',
  nextDate: '2026-12-10',
  reminderDays: '3',
  autoRenews: 'on',
};

function makeNow(): () => Date {
  return () => new Date(2026, 11, 1, 10, 0);
}

let db: Database.Database;
let repo: Repo;
let sessions: ReturnType<typeof createSessionStore>;
let sleep: ReturnType<typeof vi.fn>;
let throttle: ReturnType<typeof createThrottle>;
let app: ReturnType<typeof createApp>;
let now: () => Date;

function buildApp(publicUrl = PUBLIC): ReturnType<typeof createApp> {
  return createApp({ repo, now, sessions, publicUrl, throttle });
}

beforeEach(() => {
  db = openDb(':memory:');
  repo = createRepo(db);
  sessions = createSessionStore(db);
  now = makeNow();
  sleep = vi.fn(async () => {});
  throttle = createThrottle({ sleep });
  app = buildApp();
});

afterEach(() => {
  db.close();
});

function setPassword(): void {
  sessions.setPassword(PASSWORD, now());
}

function login(
  password = PASSWORD,
  target: ReturnType<typeof createApp> = app,
  headers: Record<string, string> = { Origin: PUBLIC },
): Promise<Response> {
  return target.request('/login', {
    method: 'POST',
    headers,
    body: new URLSearchParams({ password }),
  });
}

function cookieOf(response: Response): string {
  const header = response.headers.get('set-cookie') ?? '';
  const match = /subtrack_session=([^;]+)/.exec(header);
  if (match === null) {
    throw new Error(`no session cookie in ${header}`);
  }
  return match[1] ?? '';
}

async function loggedIn(target: ReturnType<typeof createApp> = app): Promise<string> {
  return cookieOf(await login(PASSWORD, target));
}

function get(path: string, cookie?: string): Promise<Response> {
  return app.request(path, {
    headers: cookie === undefined ? {} : { Cookie: `subtrack_session=${cookie}` },
  });
}

function post(
  path: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<Response> {
  return app.request(path, {
    method: 'POST',
    headers,
    body: new URLSearchParams(fields),
  });
}

describe('login and sessions', () => {
  it('no_password_503', async () => {
    const dashboard = await get('/');
    expect(dashboard.status).toBe(503);
    expect(await dashboard.text()).toContain('Run "subtrack set-password"');

    const loginPage = await get('/login');
    expect(loginPage.status).toBe(503);
    expect(await loginPage.text()).toContain('Run "subtrack set-password"');
  });

  it('redirect_to_login', async () => {
    setPassword();

    const response = await get('/');

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/login');
  });

  it('post_without_session_401', async () => {
    setPassword();

    const response = await post('/new', VALID_FIELDS, { Origin: PUBLIC });

    expect(response.status).toBe(401);
    expect(repo.list()).toEqual([]);
  });

  it('login_ok', async () => {
    setPassword();

    const response = await login();
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/');

    const header = response.headers.get('set-cookie') ?? '';
    expect(header).toContain('subtrack_session=');
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Lax');
    expect(header).toContain('Path=/');
    expect(header).toContain('Max-Age=2592000');
    expect(header).not.toContain('Secure');

    const dashboard = await get('/', cookieOf(response));
    expect(dashboard.status).toBe(200);

    const secureApp = buildApp('https://subs.example.test');
    const secureLogin = await login(PASSWORD, secureApp, {
      Origin: 'https://subs.example.test',
    });
    expect(secureLogin.status).toBe(302);
    expect(secureLogin.headers.get('set-cookie') ?? '').toContain('Secure');
  });

  it('login_wrong', async () => {
    setPassword();

    const response = await login('wrong horse battery');

    expect(response.status).toBe(401);
    expect(await response.text()).toContain('Wrong password');
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('logout', async () => {
    setPassword();
    const cookie = await loggedIn();

    const response = await post('/logout', {}, {
      Cookie: `subtrack_session=${cookie}`,
      Origin: PUBLIC,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/login');
    const header = response.headers.get('set-cookie') ?? '';
    expect(header).toContain('subtrack_session=');
    expect(header).toContain('Max-Age=0');

    const after = await get('/', cookie);
    expect(after.status).toBe(302);
    expect(after.headers.get('location')).toBe('/login');
  });

  it('review_focus_4', async () => {
    setPassword();
    const cookie = await loggedIn();

    const crossSite = await post('/new', VALID_FIELDS, {
      Cookie: `subtrack_session=${cookie}`,
      Origin: 'https://evil.example',
    });
    expect(crossSite.status).toBe(403);
    expect(repo.list()).toEqual([]);

    const noOrigin = await post('/new', VALID_FIELDS, {
      Cookie: `subtrack_session=${cookie}`,
    });
    expect(noOrigin.status).toBe(403);
    expect(repo.list()).toEqual([]);

    const referer = await post('/new', VALID_FIELDS, {
      Cookie: `subtrack_session=${cookie}`,
      Referer: 'http://127.0.0.1:4317/new',
    });
    expect(referer.status).toBe(302);
    expect(repo.list()).toHaveLength(1);

    const crossSiteDelete = await post('/1/delete', {}, {
      Cookie: `subtrack_session=${cookie}`,
      Origin: 'https://evil.example',
    });
    expect(crossSiteDelete.status).toBe(403);
    expect(repo.get(1)).toBeDefined();
  });

  it('throttle_key', async () => {
    setPassword();

    const baseline = await login('wrong horse battery', app, {
      Origin: PUBLIC,
      'CF-Connecting-IP': '198.51.100.9',
    });
    const baselineBody = await baseline.text();
    expect(sleep).not.toHaveBeenCalled();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await login('wrong horse battery', app, {
        Origin: PUBLIC,
        'CF-Connecting-IP': '203.0.113.7',
      });
      expect(failed.status).toBe(401);
    }
    expect(sleep).not.toHaveBeenCalled();

    const throttled = await login('wrong horse battery', app, {
      Origin: PUBLIC,
      'CF-Connecting-IP': '203.0.113.7',
    });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(3000);
    expect(throttled.status).toBe(baseline.status);
    expect(await throttled.text()).toBe(baselineBody);

    const other = await login('wrong horse battery', app, {
      Origin: PUBLIC,
      'CF-Connecting-IP': '198.51.100.9',
    });
    expect(other.status).toBe(401);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('login_page', async () => {
    setPassword();

    const response = await get('/login');
    expect(response.status).toBe(200);

    const body = await response.text();
    const form = /<form method="post" action="\/login">[\s\S]*?<\/form>/.exec(body);
    expect(form).not.toBeNull();
    const markup = form?.[0] ?? '';
    expect((markup.match(/<input[^>]*type="password"/g) ?? []).length).toBe(1);
    expect(markup).toContain('name="password"');
    expect(markup).toContain('autocomplete="current-password"');
  });
});

describe('restyled login', () => {
  it('login_card: the login page uses the card, tokens and page header', async () => {
    setPassword();

    const response = await get('/login');
    expect(response.status).toBe(200);

    const body = await response.text();
    expect(body).toContain('class="card"');
    expect(body).toContain('--color-accent');
    expect(body).toContain('prefers-color-scheme: dark');
    expect(body).toContain('[data-theme="dark"]');
    expect(body).toContain('class="page-header"');
    expect(body).toMatch(/<button[^>]*data-theme-toggle[^>]*>/);
  });

  it('login_wrong_inline: a wrong password links the inline error from the input', async () => {
    setPassword();

    const response = await login('wrong horse battery');
    expect(response.status).toBe(401);

    const body = await response.text();
    const input = /<input[^>]*type="password"[^>]*>/.exec(body);
    expect(input).not.toBeNull();
    expect(input?.[0]).toContain('aria-invalid="true"');
    const describedBy = /aria-describedby="([^"]*)"/.exec(input?.[0] ?? '');
    expect(describedBy?.[1]?.split(' ')).toContain('password-error');
    expect(body).toMatch(/id="password-error"[^>]*>[\s\S]*?Wrong password/);
  });

  it('login_header: the login page has one header with only the theme button', async () => {
    setPassword();

    const response = await get('/login');
    expect(response.status).toBe(200);

    const body = await response.text();
    expect(body).not.toContain('<nav');
    expect(body).not.toContain('action="/logout"');
    expect(body).not.toContain('href="/settings"');
    expect((body.match(/class="page-header"/g) ?? []).length).toBe(1);
    expect(body).toMatch(/<button[^>]*data-theme-toggle[^>]*>/);
  });
});

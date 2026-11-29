import { getConnInfo } from '@hono/node-server/conninfo';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

import { SESSION_COOKIE, createGuard } from '../auth/guard.js';
import { verifyPassword } from '../auth/password.js';
import type { SessionStore } from '../auth/sessions.js';
import { createThrottle } from '../auth/throttle.js';
import type { Repo } from '../db/repo.js';
import { todayLocal } from '../domain/dates.js';
import { resumedNextDate } from '../domain/plan.js';
import type { Settings, Subscription } from '../domain/types.js';
import { parseSubscriptionForm } from '../domain/validate.js';
import { clientScript } from './client.js';
import { summarize } from './summary.js';
import {
  Dashboard,
  type FormErrors,
  type FormValues,
  Layout,
  LoginPage,
  SettingsForm,
  SubscriptionForm,
  valuesFromSubscription,
} from './views.js';

const ID_PATTERN = /^\d+$/;
const SESSION_MAX_AGE_SECONDS = 2592000;

export interface AppDeps {
  repo: Repo;
  now: () => Date;
  sessions: SessionStore;
  publicUrl: string;
  throttle?: ReturnType<typeof createThrottle>;
}

function clientKey(c: Context): string {
  const forwarded = c.req.header('CF-Connecting-IP')?.trim();
  if (forwarded !== undefined && forwarded !== '') {
    return forwarded;
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function newFormValues(settings: Settings): FormValues {
  return {
    name: '',
    price: '',
    cycle: 'monthly',
    nextDate: '',
    reminderDays: String(settings.defaultReminderDays),
    autoRenews: 'on',
    category: '',
    notes: '',
    status: 'active',
    resumeDate: '',
  };
}

async function readForm(c: Context): Promise<FormValues> {
  const body = await c.req.parseBody();
  const form: FormValues = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      form[key] = value;
    }
  }
  return form;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  const repo = deps.repo;
  const throttle = deps.throttle ?? createThrottle();
  const today = () => todayLocal(deps.now());

  app.use(
    '*',
    createGuard({
      sessions: deps.sessions,
      publicUrl: deps.publicUrl,
      now: deps.now,
    }),
  );

  function findSubscription(raw: string | undefined): Subscription | undefined {
    if (raw === undefined || !ID_PATTERN.test(raw)) {
      return undefined;
    }
    return repo.get(Number(raw));
  }

  app.get('/app.js', (c) =>
    c.body(clientScript, 200, {
      'Content-Type': 'text/javascript; charset=utf-8',
    }),
  );

  app.get('/login', (c) => c.html(<LoginPage />));

  app.post('/login', async (c) => {
    const form = await readForm(c);
    const password = form.password ?? '';
    const key = clientKey(c);
    await throttle.before(key, deps.now());

    const stored = deps.sessions.getPasswordHash();
    if (stored !== null && verifyPassword(password, stored)) {
      throttle.succeed(key);
      const token = deps.sessions.create(deps.now());
      setCookie(c, SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        maxAge: SESSION_MAX_AGE_SECONDS,
        secure: deps.publicUrl.startsWith('https:'),
      });
      return c.redirect('/', 302);
    }

    throttle.fail(key, deps.now());
    return c.html(<LoginPage error="Wrong password" />, 401);
  });

  app.post('/logout', (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token !== undefined) {
      deps.sessions.destroy(token);
    }
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.redirect('/login', 302);
  });

  app.get('/', (c) => {
    const settings = repo.getSettings();
    const subs = repo.list();
    const current = today();
    return c.html(
      <Layout title="Subscriptions">
        <Dashboard
          summary={summarize(subs, current)}
          subs={subs}
          settings={settings}
          today={current}
        />
      </Layout>,
    );
  });

  app.get('/new', (c) => {
    const settings = repo.getSettings();
    return c.html(
      <Layout title="Add subscription">
        <SubscriptionForm
          mode="new"
          values={newFormValues(settings)}
          errors={{}}
        />
      </Layout>,
    );
  });

  app.post('/new', async (c) => {
    const settings = repo.getSettings();
    const form = await readForm(c);
    const result = parseSubscriptionForm(form, settings, today());

    if (!result.ok) {
      return c.html(
        <Layout title="Add subscription">
          <SubscriptionForm mode="new" values={form} errors={result.errors} />
        </Layout>,
        400,
      );
    }

    repo.create(result.value);
    return c.redirect('/', 302);
  });

  app.get('/:id/edit', (c) => {
    const sub = findSubscription(c.req.param('id'));
    if (sub === undefined) {
      return c.notFound();
    }

    return c.html(
      <Layout title={`Edit ${sub.name}`}>
        <SubscriptionForm
          mode="edit"
          id={sub.id}
          name={sub.name}
          values={valuesFromSubscription(sub)}
          errors={{}}
        />
      </Layout>,
    );
  });

  app.post('/:id/edit', async (c) => {
    const sub = findSubscription(c.req.param('id'));
    if (sub === undefined) {
      return c.notFound();
    }

    const settings = repo.getSettings();
    const form = await readForm(c);
    const result = parseSubscriptionForm(form, settings, today());

    if (!result.ok) {
      const values = {
        ...valuesFromSubscription(sub),
        ...form,
        autoRenews: form.autoRenews === 'on' ? 'on' : '',
      };
      return c.html(
        <Layout title={`Edit ${sub.name}`}>
          <SubscriptionForm
            mode="edit"
            id={sub.id}
            name={sub.name}
            values={values}
            errors={result.errors}
          />
        </Layout>,
        400,
      );
    }

    const updated = repo.update(sub.id, result.value);
    if (
      sub.status === 'paused' &&
      result.value.status === 'active' &&
      result.value.nextDate === sub.nextDate
    ) {
      const nextDate = resumedNextDate(updated, today());
      if (nextDate === null) {
        repo.setStatus(sub.id, 'expired');
      } else {
        repo.activate(sub.id, nextDate);
      }
    }
    return c.redirect('/', 302);
  });

  app.post('/:id/pause', (c) => {
    const sub = findSubscription(c.req.param('id'));
    if (sub === undefined) {
      return c.notFound();
    }
    if (sub.status !== 'active' && sub.status !== 'trial') {
      return c.text('Only active or trial subscriptions can be paused', 409);
    }

    repo.pause(sub.id, null);
    return c.redirect('/', 302);
  });

  app.post('/:id/resume', (c) => {
    const sub = findSubscription(c.req.param('id'));
    if (sub === undefined) {
      return c.notFound();
    }
    if (sub.status !== 'paused') {
      return c.text('Only paused subscriptions can be resumed', 409);
    }

    const nextDate = resumedNextDate(sub, today());
    if (nextDate === null) {
      repo.setStatus(sub.id, 'expired');
    } else {
      repo.activate(sub.id, nextDate);
    }
    return c.redirect('/', 302);
  });

  app.post('/:id/cancel', (c) => {
    const sub = findSubscription(c.req.param('id'));
    if (sub === undefined) {
      return c.notFound();
    }

    repo.setStatus(sub.id, 'cancelled');
    return c.redirect('/', 302);
  });

  app.post('/:id/delete', (c) => {
    const sub = findSubscription(c.req.param('id'));
    if (sub === undefined) {
      return c.notFound();
    }

    repo.remove(sub.id);
    return c.redirect('/', 302);
  });

  app.get('/settings', (c) => {
    const settings = repo.getSettings();
    return c.html(
      <Layout title="Settings">
        <SettingsForm
          values={{
            currencySymbol: settings.currencySymbol,
            defaultReminderDays: String(settings.defaultReminderDays),
          }}
          errors={{}}
        />
      </Layout>,
    );
  });

  app.post('/settings', async (c) => {
    const form = await readForm(c);
    const errors: FormErrors = {};

    const currencySymbol = (form.currencySymbol ?? '').trim();
    const symbolLength = [...currencySymbol].length;
    if (symbolLength < 1 || symbolLength > 3) {
      errors.currencySymbol = 'Enter 1 to 3 characters for the currency symbol';
    }

    const daysRaw = (form.defaultReminderDays ?? '').trim();
    let defaultReminderDays = 0;
    if (!/^\d+$/.test(daysRaw)) {
      errors.defaultReminderDays = 'Enter reminder days between 0 and 365';
    } else {
      defaultReminderDays = Number(daysRaw);
      if (defaultReminderDays < 0 || defaultReminderDays > 365) {
        errors.defaultReminderDays = 'Enter reminder days between 0 and 365';
      }
    }

    if (Object.keys(errors).length > 0) {
      return c.html(
        <Layout title="Settings">
          <SettingsForm values={form} errors={errors} />
        </Layout>,
        400,
      );
    }

    repo.saveSettings({ currencySymbol, defaultReminderDays });
    return c.redirect('/', 302);
  });

  return app;
}

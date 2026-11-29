import { Hono } from 'hono';
import type { Context } from 'hono';

import type { Repo } from '../db/repo.js';
import { todayLocal } from '../domain/dates.js';
import { resumedNextDate } from '../domain/plan.js';
import type { Settings, Subscription } from '../domain/types.js';
import { parseSubscriptionForm } from '../domain/validate.js';
import { summarize } from './summary.js';
import {
  Dashboard,
  type FormErrors,
  type FormValues,
  Layout,
  SettingsForm,
  SubscriptionForm,
  valuesFromSubscription,
} from './views.js';

const ID_PATTERN = /^\d+$/;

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

export function createApp(deps: { repo: Repo; now: () => Date }): Hono {
  const app = new Hono();
  const repo = deps.repo;
  const today = () => todayLocal(deps.now());

  function findSubscription(raw: string | undefined): Subscription | undefined {
    if (raw === undefined || !ID_PATTERN.test(raw)) {
      return undefined;
    }
    return repo.get(Number(raw));
  }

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

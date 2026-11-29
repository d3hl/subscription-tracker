import { raw } from 'hono/html';
import type { FC, PropsWithChildren } from 'hono/jsx';

import { daysBetween, formatShort } from '../domain/dates.js';
import { formatMoney, monthlyCents } from '../domain/money.js';
import type { Settings, Subscription } from '../domain/types.js';
import { CYCLE_SUFFIX, CYCLES, STATUSES } from '../domain/types.js';
import { css } from './style.css.js';
import type { Summary } from './summary.js';

export type FormValues = Record<string, string>;
export type FormErrors = Record<string, string>;

export const Layout: FC<PropsWithChildren<{ title: string; loggedIn?: boolean }>> = ({
  title,
  loggedIn = true,
  children,
}) => (
  <>
    {raw('<!doctype html>')}
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <style>{raw(css)}</style>
      </head>
      <body>
        <nav>
          <a class="brand" href="/">
            Subscriptions
          </a>
          {loggedIn ? (
            <>
              <a href="/new">Add new</a>
              <a href="/settings">Settings</a>
              <form class="logout" method="post" action="/logout">
                <button type="submit">Log out</button>
              </form>
            </>
          ) : null}
        </nav>
        <main>{children}</main>
      </body>
    </html>
  </>
);

export interface LoginPageProps {
  error?: string;
}

export const LoginPage: FC<LoginPageProps> = ({ error }) => (
  <Layout title="Log in" loggedIn={false}>
    <h1>Log in</h1>
    <form method="post" action="/login">
      <label>
        Password
        <input
          type="password"
          name="password"
          autocomplete="current-password"
        />
      </label>
      {error ? <p class="error">{error}</p> : null}
      <div class="actions">
        <button type="submit">Log in</button>
      </div>
    </form>
  </Layout>
);

export interface DashboardProps {
  summary: Summary;
  subs: Subscription[];
  settings: Settings;
  today: string;
}

export const Dashboard: FC<DashboardProps> = ({
  summary,
  subs,
  settings,
  today,
}) => {
  const symbol = settings.currencySymbol;
  const sorted = [...subs].sort(
    (a, b) =>
      a.nextDate.localeCompare(b.nextDate) || a.name.localeCompare(b.name),
  );

  return (
    <>
      <h1>Subscriptions</h1>
      <p class="total">
        Monthly: <strong>{formatMoney(summary.monthlyTotalCents, symbol)}</strong>
      </p>

      <section>
        <h2>Upcoming (next 30 days)</h2>
        {summary.upcoming.length === 0 ? (
          <p>Nothing due in the next 30 days.</p>
        ) : (
          <ul class="upcoming">
            {summary.upcoming.map((sub) => {
              const dueIn = daysBetween(today, sub.nextDate);
              const insideReminderWindow = dueIn <= sub.reminderDays;
              return (
                <li class={insideReminderWindow ? 'warning' : undefined}>
                  {insideReminderWindow ? (
                    <span title="Reminder due">{'\u26a0'}</span>
                  ) : null}{' '}
                  {sub.name} — {formatShort(sub.nextDate)} (in {dueIn} days){' '}
                  {formatMoney(sub.priceCents, symbol)}/
                  {CYCLE_SUFFIX[sub.cycle]}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2>By category</h2>
        {summary.byCategory.length === 0 ? (
          <p>No active subscriptions yet.</p>
        ) : (
          <ul class="categories">
            {summary.byCategory.map((entry) => (
              <li>
                {entry.category}: {formatMoney(entry.monthlyCents, symbol)}/mo
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>All subscriptions</h2>
        {sorted.length === 0 ? (
          <p>No subscriptions yet. Add one to get started.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Price</th>
                <th>Cycle</th>
                <th>Next date</th>
                <th>Monthly</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((sub) => {
                const inactive =
                  sub.status === 'cancelled' || sub.status === 'expired';
                return (
                  <tr class={inactive ? 'inactive' : undefined}>
                    <td>{sub.name}</td>
                    <td>{formatMoney(sub.priceCents, symbol)}</td>
                    <td>{sub.cycle}</td>
                    <td>{formatShort(sub.nextDate)}</td>
                    <td>
                      {formatMoney(
                        monthlyCents(sub.priceCents, sub.cycle),
                        symbol,
                      )}
                    </td>
                    <td>{sub.status}</td>
                    <td>
                      <a href={`/${sub.id}/edit`}>Edit</a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p>
          <a href="/new">+ Add new</a>
        </p>
      </section>
    </>
  );
};

export interface SubscriptionFormProps {
  mode: 'new' | 'edit';
  values: FormValues;
  errors: FormErrors;
  id?: number;
  name?: string;
}

export const SubscriptionForm: FC<SubscriptionFormProps> = ({
  mode,
  values,
  errors,
  id,
  name,
}) => {
  const action = mode === 'edit' ? `/${id}/edit` : '/new';

  return (
    <>
      <h1>{mode === 'edit' ? 'Edit subscription' : 'Add subscription'}</h1>
      <form method="post" action={action}>
        <label>
          Name
          <input type="text" name="name" value={values.name ?? ''} />
          {errors.name ? <span class="error">{errors.name}</span> : null}
        </label>

        <label>
          Price
          <input type="text" name="price" value={values.price ?? ''} />
          {errors.price ? <span class="error">{errors.price}</span> : null}
        </label>

        <label>
          Billing cycle
          <select name="cycle">
            {CYCLES.map((cycle) => (
              <option value={cycle} selected={values.cycle === cycle}>
                {cycle}
              </option>
            ))}
          </select>
          {errors.cycle ? <span class="error">{errors.cycle}</span> : null}
        </label>

        <label>
          Next date
          <input
            type="date"
            name="nextDate"
            value={values.nextDate ?? ''}
          />
          {errors.nextDate ? (
            <span class="error">{errors.nextDate}</span>
          ) : null}
        </label>

        <label>
          Resume on
          <input
            type="date"
            name="resumeDate"
            value={values.resumeDate ?? ''}
          />
          {errors.resumeDate ? (
            <span class="error">{errors.resumeDate}</span>
          ) : null}
        </label>

        <label>
          Reminder days
          <input
            type="number"
            name="reminderDays"
            min="0"
            max="365"
            value={values.reminderDays ?? ''}
          />
          {errors.reminderDays ? (
            <span class="error">{errors.reminderDays}</span>
          ) : null}
        </label>

        <label>
          <span>
            <input
              type="checkbox"
              name="autoRenews"
              value="on"
              checked={values.autoRenews === 'on'}
            />{' '}
            Renews automatically
          </span>
        </label>

        <label>
          Category
          <input type="text" name="category" value={values.category ?? ''} />
        </label>

        <label>
          Notes
          <textarea name="notes" rows={3}>
            {values.notes ?? ''}
          </textarea>
        </label>

        <label>
          Status
          <select name="status">
            {STATUSES.map((status) => (
              <option value={status} selected={values.status === status}>
                {status}
              </option>
            ))}
          </select>
          {errors.status ? (
            <span class="error">{errors.status}</span>
          ) : null}
        </label>

        <div class="actions">
          <button type="submit">
            {mode === 'edit' ? 'Save changes' : 'Add subscription'}
          </button>
          <a href="/">Back to dashboard</a>
        </div>
      </form>

      {mode === 'edit' && id !== undefined ? (
        <div class="actions">
          {values.status === 'active' || values.status === 'trial' ? (
            <form method="post" action={`/${id}/pause`}>
              <button type="submit">Pause</button>
            </form>
          ) : null}
          {values.status === 'paused' ? (
            <form method="post" action={`/${id}/resume`}>
              <button type="submit">Resume</button>
            </form>
          ) : null}
          <form method="post" action={`/${id}/cancel`}>
            <button type="submit">Cancel subscription</button>
          </form>
          <form method="post" action={`/${id}/delete`}>
            <button
              type="submit"
              onclick={`return confirm(${JSON.stringify(`Delete ${name ?? ''}?`)})`}
            >
              Delete
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
};

export interface SettingsFormProps {
  values: FormValues;
  errors: FormErrors;
}

export const SettingsForm: FC<SettingsFormProps> = ({ values, errors }) => (
  <>
    <h1>Settings</h1>
    <form method="post" action="/settings">
      <label>
        Currency symbol
        <input
          type="text"
          name="currencySymbol"
          maxlength={3}
          value={values.currencySymbol ?? ''}
        />
        {errors.currencySymbol ? (
          <span class="error">{errors.currencySymbol}</span>
        ) : null}
      </label>

      <label>
        Default reminder days
        <input
          type="number"
          name="defaultReminderDays"
          min="0"
          max="365"
          value={values.defaultReminderDays ?? ''}
        />
        {errors.defaultReminderDays ? (
          <span class="error">{errors.defaultReminderDays}</span>
        ) : null}
      </label>

      <div class="actions">
        <button type="submit">Save settings</button>
        <a href="/">Back to dashboard</a>
      </div>
    </form>
  </>
);

export function valuesFromSubscription(sub: Subscription): FormValues {
  return {
    name: sub.name,
    price: formatMoney(sub.priceCents, ''),
    cycle: sub.cycle,
    nextDate: sub.nextDate,
    reminderDays: String(sub.reminderDays),
    autoRenews: sub.autoRenews ? 'on' : '',
    category: sub.category ?? '',
    notes: sub.notes ?? '',
    status: sub.status,
    resumeDate: sub.resumeDate ?? '',
  };
}

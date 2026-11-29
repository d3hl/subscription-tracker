import { raw } from 'hono/html';
import type { Child, FC, PropsWithChildren } from 'hono/jsx';

import { formatMoney } from '../domain/money.js';
import type { Subscription } from '../domain/types.js';
import { CYCLES, STATUSES } from '../domain/types.js';
import { css } from './style.css.js';

export {
  Dashboard,
  type DashboardProps,
} from './dashboard.js';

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
        <script src="/app.js" defer></script>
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

export interface PageHeaderProps {
  title: string;
  back?: boolean;
}

export const PageHeader: FC<PageHeaderProps> = ({ title, back = true }) => (
  <header class="page-header">
    <div class="page-heading">
      <h1>{title}</h1>
    </div>
    <div class="header-actions">
      <button
        type="button"
        class="theme-button"
        data-control="theme"
        data-theme-toggle
        aria-label="Toggle colour theme"
        hidden
      >
        {'\u25d0'}
      </button>
      {back ? (
        <a class="secondary" href="/">
          Back to dashboard
        </a>
      ) : null}
    </div>
  </header>
);

interface FieldProps extends PropsWithChildren {
  name: string;
  label: string;
  error?: string;
  hint?: string;
  checkbox?: boolean;
  resumeField?: boolean;
}

function describedBy(
  name: string,
  error?: string,
  hint?: string,
): string | undefined {
  const ids: string[] = [];
  if (hint !== undefined) {
    ids.push(`${name}-hint`);
  }
  if (error !== undefined) {
    ids.push(`${name}-error`);
  }
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export const Field: FC<FieldProps> = ({
  name,
  label,
  error,
  hint,
  checkbox = false,
  resumeField = false,
  children,
}) => (
  <div
    class={checkbox ? 'field field-checkbox' : 'field'}
    data-resume-field={resumeField ? 'true' : undefined}
  >
    {checkbox ? (
      <label class="checkbox" for={name}>
        {children}
        {' '}
        {label}
      </label>
    ) : (
      <>
        <label for={name}>{label}</label>
        {children as Child}
      </>
    )}
    {hint !== undefined ? (
      <p class="field-hint" id={`${name}-hint`}>
        {hint}
      </p>
    ) : null}
    {error !== undefined ? (
      <p class="field-error" id={`${name}-error`}>
        <span class="field-error-icon" aria-hidden="true">
          !
        </span>{' '}
        {error}
      </p>
    ) : null}
  </div>
);

export interface LoginPageProps {
  error?: string;
}

export const LoginPage: FC<LoginPageProps> = ({ error }) => (
  <Layout title="Log in" loggedIn={false}>
    <PageHeader title="Log in" back={false} />
    <section class="card">
      <form method="post" action="/login">
        <Field name="password" label="Password" error={error}>
          <input
            type="password"
            id="password"
            name="password"
            autocomplete="current-password"
            aria-describedby={describedBy('password', error)}
            aria-invalid={error !== undefined ? 'true' : undefined}
          />
        </Field>
        <div class="actions">
          <button type="submit" class="primary">
            Log in
          </button>
        </div>
      </form>
    </section>
  </Layout>
);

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
      <PageHeader
        title={mode === 'edit' ? 'Edit subscription' : 'Add subscription'}
      />
      <section class="card">
        <form method="post" action={action}>
          <Field name="name" label="Name" error={errors.name}>
            <input
              type="text"
              id="name"
              name="name"
              value={values.name ?? ''}
              aria-describedby={describedBy('name', errors.name)}
              aria-invalid={errors.name !== undefined ? 'true' : undefined}
            />
          </Field>

          <Field name="price" label="Price" error={errors.price}>
            <input
              type="text"
              id="price"
              name="price"
              value={values.price ?? ''}
              aria-describedby={describedBy('price', errors.price)}
              aria-invalid={errors.price !== undefined ? 'true' : undefined}
            />
          </Field>

          <Field name="cycle" label="Billing cycle" error={errors.cycle}>
            <select
              id="cycle"
              name="cycle"
              aria-describedby={describedBy('cycle', errors.cycle)}
              aria-invalid={errors.cycle !== undefined ? 'true' : undefined}
            >
              {CYCLES.map((cycle) => (
                <option value={cycle} selected={values.cycle === cycle}>
                  {cycle}
                </option>
              ))}
            </select>
          </Field>

          <Field name="nextDate" label="Next date" error={errors.nextDate}>
            <input
              type="date"
              id="nextDate"
              name="nextDate"
              value={values.nextDate ?? ''}
              aria-describedby={describedBy('nextDate', errors.nextDate)}
              aria-invalid={
                errors.nextDate !== undefined ? 'true' : undefined
              }
            />
          </Field>

          <Field
            name="resumeDate"
            label="Resume on"
            hint="Only for paused subscriptions"
            error={errors.resumeDate}
            resumeField
          >
            <input
              type="date"
              id="resumeDate"
              name="resumeDate"
              value={values.resumeDate ?? ''}
              aria-describedby={describedBy(
                'resumeDate',
                errors.resumeDate,
                'Only for paused subscriptions',
              )}
              aria-invalid={
                errors.resumeDate !== undefined ? 'true' : undefined
              }
            />
          </Field>

          <Field
            name="reminderDays"
            label="Reminder days"
            error={errors.reminderDays}
          >
            <input
              type="number"
              id="reminderDays"
              name="reminderDays"
              min="0"
              max="365"
              value={values.reminderDays ?? ''}
              aria-describedby={describedBy(
                'reminderDays',
                errors.reminderDays,
              )}
              aria-invalid={
                errors.reminderDays !== undefined ? 'true' : undefined
              }
            />
          </Field>

          <Field
            name="autoRenews"
            label="Renews automatically"
            error={errors.autoRenews}
            checkbox
          >
            <input
              type="checkbox"
              id="autoRenews"
              name="autoRenews"
              value="on"
              checked={values.autoRenews === 'on'}
              aria-describedby={describedBy(
                'autoRenews',
                errors.autoRenews,
              )}
              aria-invalid={
                errors.autoRenews !== undefined ? 'true' : undefined
              }
            />
          </Field>

          <Field name="category" label="Category" error={errors.category}>
            <input
              type="text"
              id="category"
              name="category"
              value={values.category ?? ''}
              aria-describedby={describedBy('category', errors.category)}
              aria-invalid={
                errors.category !== undefined ? 'true' : undefined
              }
            />
          </Field>

          <Field name="notes" label="Notes" error={errors.notes}>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              aria-describedby={describedBy('notes', errors.notes)}
              aria-invalid={errors.notes !== undefined ? 'true' : undefined}
            >
              {values.notes ?? ''}
            </textarea>
          </Field>

          <Field name="status" label="Status" error={errors.status}>
            <select
              id="status"
              name="status"
              data-resume-status
              aria-describedby={describedBy('status', errors.status)}
              aria-invalid={errors.status !== undefined ? 'true' : undefined}
            >
              {STATUSES.map((status) => (
                <option value={status} selected={values.status === status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>

          <div class="actions">
            <button type="submit" class="primary">
              {mode === 'edit' ? 'Save changes' : 'Add subscription'}
            </button>
            <a class="secondary" href="/">
              Back to dashboard
            </a>
          </div>
        </form>

        {mode === 'edit' && id !== undefined ? (
          <div class="actions">
            {values.status === 'active' || values.status === 'trial' ? (
              <form method="post" action={`/${id}/pause`}>
                <button type="submit" class="secondary">
                  Pause
                </button>
              </form>
            ) : null}
            {values.status === 'paused' ? (
              <form method="post" action={`/${id}/resume`}>
                <button type="submit" class="secondary">
                  Resume
                </button>
              </form>
            ) : null}
            <form method="post" action={`/${id}/cancel`}>
              <button type="submit" class="secondary">
                Cancel subscription
              </button>
            </form>
            <form method="post" action={`/${id}/delete`}>
              <button
                type="submit"
                class="secondary danger"
                onclick={`return confirm(${JSON.stringify(`Delete ${name ?? ''}?`)})`}
              >
                Delete
              </button>
            </form>
          </div>
        ) : null}
      </section>
    </>
  );
};

export interface SettingsFormProps {
  values: FormValues;
  errors: FormErrors;
}

export const SettingsForm: FC<SettingsFormProps> = ({ values, errors }) => (
  <>
    <PageHeader title="Settings" />
    <section class="card">
      <form method="post" action="/settings">
        <Field
          name="currencySymbol"
          label="Currency symbol"
          error={errors.currencySymbol}
        >
          <input
            type="text"
            id="currencySymbol"
            name="currencySymbol"
            maxlength={3}
            value={values.currencySymbol ?? ''}
            aria-describedby={describedBy(
              'currencySymbol',
              errors.currencySymbol,
            )}
            aria-invalid={
              errors.currencySymbol !== undefined ? 'true' : undefined
            }
          />
        </Field>

        <Field
          name="defaultReminderDays"
          label="Default reminder days"
          error={errors.defaultReminderDays}
        >
          <input
            type="number"
            id="defaultReminderDays"
            name="defaultReminderDays"
            min="0"
            max="365"
            value={values.defaultReminderDays ?? ''}
            aria-describedby={describedBy(
              'defaultReminderDays',
              errors.defaultReminderDays,
            )}
            aria-invalid={
              errors.defaultReminderDays !== undefined ? 'true' : undefined
            }
          />
        </Field>

        <div class="actions">
          <button type="submit" class="primary">
            Save settings
          </button>
          <a class="secondary" href="/">
            Back to dashboard
          </a>
        </div>
      </form>
    </section>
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

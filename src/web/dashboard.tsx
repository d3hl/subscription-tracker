import { daysBetween, formatShort } from '../domain/dates.js';
import { formatMoney, monthlyCents, yearlyCents } from '../domain/money.js';
import type { Cycle, Settings, Status, Subscription } from '../domain/types.js';
import { STATUSES } from '../domain/types.js';
import { categoryColour, type Summary } from './summary.js';

export interface DashboardProps {
  summary: Summary;
  subs: Subscription[];
  settings: Settings;
  today: string;
}

const STOPPED_STATUSES: readonly Status[] = ['paused', 'cancelled', 'expired'];

const CYCLE_LABEL: Record<Cycle, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};

const STATUS_LABEL: Record<Status, string> = {
  active: 'Active',
  trial: 'Trial',
  paused: 'Paused',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

const STATUS_FILTER_LABEL: Record<Status, string> = {
  active: 'Active',
  trial: 'Trial',
  paused: 'Paused',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

const KIND_LABEL = {
  renews: 'renews',
  'trial-ends': 'trial ends',
  'access-ends': 'access ends',
  resumes: 'resumes',
} as const;

function isStopped(sub: Subscription): boolean {
  return STOPPED_STATUSES.includes(sub.status);
}

function chipCategory(summary: Summary, sub: Subscription): string {
  if (categoryColour(summary, sub.category) < 4) {
    return sub.category ?? 'Other';
  }
  return 'Other';
}

function dateLine(sub: Subscription): string {
  switch (sub.status) {
    case 'active':
      return `renews ${formatShort(sub.nextDate)}`;
    case 'trial':
      return `trial ends ${formatShort(sub.nextDate)}`;
    case 'paused':
      return sub.resumeDate === null
        ? 'paused'
        : `resumes ${formatShort(sub.resumeDate)}`;
    case 'cancelled':
    case 'expired':
      return `ends ${formatShort(sub.nextDate)}`;
  }
}

function badgeFor(
  sub: Subscription,
  today: string,
): { text: string; className: string } {
  if (sub.status === 'active' && sub.autoRenews) {
    const days = daysBetween(today, sub.nextDate);
    if (days >= 0 && days <= sub.reminderDays) {
      const text =
        days === 0
          ? 'Renews today'
          : days === 1
            ? 'Renews in 1 day'
            : `Renews in ${days} days`;
      return { text, className: 'badge warning' };
    }
  }

  if (sub.status === 'cancelled') {
    return { text: STATUS_LABEL[sub.status], className: 'badge danger' };
  }

  if (sub.status === 'active') {
    return { text: STATUS_LABEL[sub.status], className: 'badge success' };
  }

  return { text: STATUS_LABEL[sub.status], className: 'badge' };
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

export function ThemeButton() {
  return (
    <button
      type="button"
      class="icon-button theme-button"
      data-control="theme"
      data-theme-toggle
      aria-label="Toggle colour theme"
      hidden
    >
      <svg
        class="icon-moon"
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
      <svg
        class="icon-sun"
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
    </button>
  );
}

export function SettingsLink() {
  return (
    <a
      class="icon-button"
      href="/settings"
      aria-label="Settings"
      title="Settings"
    >
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    </a>
  );
}

export function LogoutForm() {
  return (
    <form class="logout" method="post" action="/logout">
      <button type="submit" class="secondary">
        Log out
      </button>
    </form>
  );
}

export function Dashboard({
  summary,
  subs,
  settings,
  today,
}: DashboardProps) {
  const symbol = settings.currencySymbol;
  const sorted = [...subs].sort((a, b) => {
    const stopped =
      Number(isStopped(a)) - Number(isStopped(b));
    return (
      stopped ||
      a.nextDate.localeCompare(b.nextDate) ||
      a.name.localeCompare(b.name)
    );
  });

  const monthlyText = `${formatMoney(summary.monthlyTotalCents, symbol)} / mo`;
  const yearlyText = `${formatMoney(summary.yearlyTotalCents, symbol)} / yr`;
  const stoppedMonthlyText = `${formatMoney(summary.stopped.monthlyCents, symbol)} / mo`;
  const stoppedYearlyText = `${formatMoney(summary.stopped.yearlyCents, symbol)} / yr`;

  return (
    <>
      <header class="page-header">
        <div class="page-heading">
          <h1>Subscriptions</h1>
          <p class="sub-line">
            {subs.length} {plural(subs.length, 'subscription', 'subscriptions')}{' '}
            &middot; {formatShort(today)}
          </p>
        </div>
        <div class="header-actions">
          <div class="period-switch" data-control="period" hidden>
            <button type="button" data-period="monthly" class="active">
              Monthly
            </button>
            <button type="button" data-period="yearly">
              Yearly
            </button>
          </div>
          <ThemeButton />
          <a class="primary" href="/new">
            + Add subscription
          </a>
          <SettingsLink />
          <LogoutForm />
        </div>
      </header>

      <section class="stats" aria-label="Summary">
        <article class="stat accent">
          <h2>Monthly spend</h2>
          <p class="stat-value">
            <span class="money" data-monthly={monthlyText} data-yearly={yearlyText}>
              {monthlyText}
            </span>
          </p>
        </article>
        <article class="stat">
          <h2>Active</h2>
          <p class="stat-value">{summary.activeCount}</p>
          <p class="stat-note">
            Includes {summary.trialCount}{' '}
            {plural(summary.trialCount, 'trial', 'trials')}
          </p>
        </article>
        <article class="stat">
          <h2>Due in 7 days</h2>
          <p class="stat-value">
            {formatMoney(summary.due7.totalCents, symbol)}
          </p>
          <p class="stat-note">
            {summary.due7.count}{' '}
            {plural(summary.due7.count, 'renewal', 'renewals')}, billed amounts
          </p>
        </article>
        <article class="stat">
          <h2>Stopped</h2>
          <p class="stat-value">
            <span
              class="money"
              data-monthly={stoppedMonthlyText}
              data-yearly={stoppedYearlyText}
            >
              {stoppedMonthlyText}
            </span>
          </p>
          <p class="stat-note">
            {summary.stopped.pausedCount} paused &middot;{' '}
            {summary.stopped.cancelledCount} cancelled
          </p>
        </article>
      </section>

      <div class="dashboard-grid">
        <div class="main-column">
          <div class="toolbar">
            <input
              type="search"
              data-control="search"
              aria-label="Search subscriptions"
              placeholder="Search subscriptions"
              hidden
            />
            <select data-control="status" aria-label="Status" hidden>
              <option value="all">All statuses</option>
              {STATUSES.map((status) => (
                <option value={status}>{STATUS_FILTER_LABEL[status]}</option>
              ))}
            </select>
            <select data-control="sort" aria-label="Sort" hidden>
              <option value="next">Next renewal</option>
              <option value="name">Name</option>
              <option value="price">Price high&rarr;low</option>
              <option value="monthly">Monthly cost</option>
            </select>
            <div class="chips" data-control="chips" hidden>
              <button type="button" class="chip active" data-category="all">
                All
              </button>
              {summary.byCategory.map((entry) => (
                <button
                  type="button"
                  class="chip"
                  data-category={entry.category}
                >
                  {entry.category}
                </button>
              ))}
            </div>
          </div>

          {sorted.length === 0 ? (
            <p class="empty">No subscriptions yet. Add one to get started.</p>
          ) : (
            <ul class="rows" data-rows>
              {sorted.map((sub) => {
                const stopped = isStopped(sub);
                const category = chipCategory(summary, sub);
                const colour = categoryColour(summary, sub.category);
                const badge = badgeFor(sub, today);
                const billed = formatMoney(sub.priceCents, symbol);
                const monthly = `${formatMoney(
                  monthlyCents(sub.priceCents, sub.cycle),
                  symbol,
                )} / mo`;
                const yearly = `${formatMoney(
                  yearlyCents(sub.priceCents, sub.cycle),
                  symbol,
                )} / yr`;
                const normalised =
                  sub.cycle === 'monthly' ? null : (
                    <span
                      class="money normalised"
                      data-monthly={monthly}
                      data-yearly={yearly}
                    >
                      {monthly}
                    </span>
                  );

                return (
                  <li
                    class={`row${stopped ? ' inactive' : ''}`}
                    data-name={sub.name}
                    data-status={sub.status}
                    data-category={category}
                    data-search-category={sub.category ?? ''}
                    data-next={sub.nextDate}
                    data-price={String(sub.priceCents)}
                    data-monthly={String(
                      monthlyCents(sub.priceCents, sub.cycle),
                    )}
                  >
                    <span class={`avatar cat-${colour}`} aria-hidden="true">
                      {sub.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div class="row-main">
                      <span class="row-name">{sub.name}</span>
                      <span class="row-meta">
                        {category} &middot; {CYCLE_LABEL[sub.cycle]} &middot;{' '}
                        {dateLine(sub)}
                      </span>
                    </div>
                    <span class={badge.className}>{badge.text}</span>
                    <div class="row-price">
                      {stopped ? (
                        <>
                          <s class="money billed">{billed}</s>
                          {normalised}
                        </>
                      ) : (
                        <>
                          <span class="money billed">{billed}</span>
                          {normalised}
                        </>
                      )}
                    </div>
                    <details class="row-menu">
                      <summary aria-label={`Actions for ${sub.name}`}>
                        {'\u22ef'}
                      </summary>
                      <div class="menu-panel">
                        <a href={`/${sub.id}/edit`}>Edit</a>
                        {sub.status === 'active' || sub.status === 'trial' ? (
                          <form method="post" action={`/${sub.id}/pause`}>
                            <button type="submit">Pause</button>
                          </form>
                        ) : null}
                        {sub.status === 'paused' ? (
                          <form method="post" action={`/${sub.id}/resume`}>
                            <button type="submit">Resume</button>
                          </form>
                        ) : null}
                        {sub.status !== 'cancelled' &&
                        sub.status !== 'expired' ? (
                          <form method="post" action={`/${sub.id}/cancel`}>
                            <button type="submit">Cancel</button>
                          </form>
                        ) : null}
                        <a href={`/${sub.id}/edit`}>Delete</a>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside class="side-column">
          <section class="panel">
            <h2>Where it goes &mdash; per month</h2>
            {summary.byCategory.length === 0 ? (
              <p class="empty">No active subscriptions yet.</p>
            ) : (
              <>
                <div class="bar" aria-hidden="true">
                  {summary.byCategory.map((entry) => (
                    <span
                      class={`bar-segment cat-${entry.colour}`}
                      style={`width: ${entry.percent}%`}
                    />
                  ))}
                </div>
                <ul class="legend">
                  {summary.byCategory.map((entry) => {
                    const monthly = `${formatMoney(
                      entry.monthlyCents,
                      symbol,
                    )} / mo`;
                    const yearly = `${formatMoney(
                      entry.yearlyCents,
                      symbol,
                    )} / yr`;
                    return (
                      <li>
                        <span class={`dot cat-${entry.colour}`} />
                        <span class="legend-name">{entry.category}</span>
                        <span class="legend-percent">{entry.percent}%</span>
                        <span
                          class="money legend-amount"
                          data-monthly={monthly}
                          data-yearly={yearly}
                        >
                          {monthly}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          <section class="panel">
            <h2>Upcoming renewals &mdash; next 30 days</h2>
            {summary.upcoming.length === 0 ? (
              <p class="empty">Nothing due in the next 30 days.</p>
            ) : (
              <ul class="upcoming-list">
                {summary.upcoming.map((entry) => {
                  const days = daysBetween(today, entry.date);
                  const when =
                    days === 0
                      ? 'TODAY'
                      : days === 1
                        ? 'TOMORROW'
                        : `IN ${days} DAYS`;
                  return (
                    <li
                      class={`upcoming-card${days <= 7 ? ' warning' : ''}`}
                    >
                      <span class="upcoming-when">{when}</span>
                      <span class="upcoming-name">{entry.sub.name}</span>
                      <span class="money upcoming-price">
                        {formatMoney(entry.sub.priceCents, symbol)}
                      </span>
                      <span class="upcoming-kind">
                        {KIND_LABEL[entry.kind]}
                        {entry.bills ? '' : ' · no charge'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <p class="footer-note">
        Amounts in {symbol}. Paused and cancelled subscriptions stay listed below
        active ones.
      </p>
    </>
  );
}

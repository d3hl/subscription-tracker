import type Database from 'better-sqlite3';

import type {
  Cycle,
  Settings,
  Status,
  Subscription,
} from '../domain/types.js';
import { createImportStore } from './imports.js';

export type SubscriptionInput = Omit<
  Subscription,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'anchorDay'
  | 'status'
  | 'resumeDate'
  | 'emailSender'
> & {
  status?: Status;
  resumeDate?: string | null;
  emailSender?: string | null;
};

export interface Repo {
  list(): Subscription[];
  get(id: number): Subscription | undefined;
  create(input: SubscriptionInput): Subscription;
  update(id: number, input: SubscriptionInput): Subscription;
  remove(id: number): void;
  setStatus(id: number, status: Status): void;
  setNextDate(id: number, nextDate: string): void;
  activate(id: number, nextDate: string): void;
  pause(id: number, resumeDate: string | null): void;
  wasSent(subId: number, dueDate: string): boolean;
  recordSent(subId: number, dueDate: string, sentAt: string): boolean;
  getSettings(): Settings;
  saveSettings(s: Settings): void;
}

interface SubscriptionRow {
  id: number;
  name: string;
  price_cents: number;
  cycle: string;
  next_date: string;
  anchor_day: number;
  auto_renews: number;
  reminder_days: number;
  category: string | null;
  notes: string | null;
  status: string;
  resume_date: string | null;
  email_sender: string | null;
  created_at: string;
  updated_at: string;
}

function toSubscription(row: SubscriptionRow): Subscription {
  return {
    id: row.id,
    name: row.name,
    priceCents: row.price_cents,
    cycle: row.cycle as Cycle,
    nextDate: row.next_date,
    anchorDay: row.anchor_day,
    autoRenews: row.auto_renews === 1,
    reminderDays: row.reminder_days,
    category: row.category,
    notes: row.notes,
    status: row.status as Status,
    resumeDate: row.resume_date,
    emailSender: row.email_sender,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function anchorDayOf(nextDate: string): number {
  return Number(nextDate.slice(-2));
}

export function createRepo(db: Database.Database): Repo {
  const imports = createImportStore(db);

  const selectAll = db.prepare(
    'SELECT * FROM subscriptions ORDER BY next_date, name',
  );
  const selectById = db.prepare('SELECT * FROM subscriptions WHERE id = ?');

  const insert = db.prepare(`
    INSERT INTO subscriptions (
      name, price_cents, cycle, next_date, anchor_day, auto_renews,
      reminder_days, category, notes, status, resume_date, email_sender,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateRow = db.prepare(`
    UPDATE subscriptions SET
      name = ?, price_cents = ?, cycle = ?, next_date = ?, anchor_day = ?,
      auto_renews = ?, reminder_days = ?, category = ?, notes = ?, status = ?,
      resume_date = ?, email_sender = ?, updated_at = ?
    WHERE id = ?
  `);

  const deleteReminders = db.prepare(
    'DELETE FROM reminders_sent WHERE subscription_id = ?',
  );
  const deleteSubscription = db.prepare(
    'DELETE FROM subscriptions WHERE id = ?',
  );
  const deleteOne = db.transaction((id: number) => {
    imports.dismissForSubscription(id, new Date().toISOString());
    deleteReminders.run(id);
    deleteSubscription.run(id);
  });

  const updateStatus = db.prepare(
    'UPDATE subscriptions SET status = ?, updated_at = ? WHERE id = ?',
  );
  const updateNextDate = db.prepare(
    'UPDATE subscriptions SET next_date = ?, updated_at = ? WHERE id = ?',
  );
  const updateActivate = db.prepare(
    'UPDATE subscriptions SET status = ?, next_date = ?, resume_date = NULL, updated_at = ? WHERE id = ?',
  );
  const updatePause = db.prepare(
    'UPDATE subscriptions SET status = ?, resume_date = ?, updated_at = ? WHERE id = ?',
  );

  const selectSent = db.prepare(
    'SELECT 1 FROM reminders_sent WHERE subscription_id = ? AND due_date = ?',
  );
  const insertSent = db.prepare(
    'INSERT OR IGNORE INTO reminders_sent (subscription_id, due_date, sent_at) VALUES (?, ?, ?)',
  );

  const selectSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
  const upsertSetting = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );

  function get(id: number): Subscription | undefined {
    const row = selectById.get(id) as SubscriptionRow | undefined;
    return row ? toSubscription(row) : undefined;
  }

  function findSettingsValue(key: string): string | undefined {
    const row = selectSetting.get(key) as { value: string } | undefined;
    return row?.value;
  }

  return {
    list(): Subscription[] {
      return (selectAll.all() as SubscriptionRow[]).map(toSubscription);
    },

    get,

    create(input: SubscriptionInput): Subscription {
      const now = new Date().toISOString();
      const result = insert.run(
        input.name,
        input.priceCents,
        input.cycle,
        input.nextDate,
        anchorDayOf(input.nextDate),
        input.autoRenews ? 1 : 0,
        input.reminderDays,
        input.category,
        input.notes,
        input.status ?? 'active',
        input.resumeDate ?? null,
        input.emailSender ?? null,
        now,
        now,
      );
      return get(Number(result.lastInsertRowid))!;
    },

    update(id: number, input: SubscriptionInput): Subscription {
      const existing = get(id);
      if (!existing) {
        throw new Error('Subscription not found');
      }

      const anchorDay =
        input.nextDate === existing.nextDate
          ? existing.anchorDay
          : anchorDayOf(input.nextDate);

      updateRow.run(
        input.name,
        input.priceCents,
        input.cycle,
        input.nextDate,
        anchorDay,
        input.autoRenews ? 1 : 0,
        input.reminderDays,
        input.category,
        input.notes,
        input.status ?? existing.status,
        input.resumeDate ?? null,
        input.emailSender === undefined
          ? existing.emailSender
          : input.emailSender,
        new Date().toISOString(),
        id,
      );
      return get(id)!;
    },

    remove(id: number): void {
      deleteOne(id);
    },

    setStatus(id: number, status: Status): void {
      updateStatus.run(status, new Date().toISOString(), id);
    },

    setNextDate(id: number, nextDate: string): void {
      updateNextDate.run(nextDate, new Date().toISOString(), id);
    },

    activate(id: number, nextDate: string): void {
      updateActivate.run('active', nextDate, new Date().toISOString(), id);
    },

    pause(id: number, resumeDate: string | null): void {
      updatePause.run('paused', resumeDate, new Date().toISOString(), id);
    },

    wasSent(subId: number, dueDate: string): boolean {
      return selectSent.get(subId, dueDate) !== undefined;
    },

    recordSent(subId: number, dueDate: string, sentAt: string): boolean {
      return insertSent.run(subId, dueDate, sentAt).changes === 1;
    },

    getSettings(): Settings {
      return {
        currencySymbol: findSettingsValue('currencySymbol') ?? '$',
        defaultReminderDays: Number(
          findSettingsValue('defaultReminderDays') ?? 3,
        ),
      };
    },

    saveSettings(s: Settings): void {
      upsertSetting.run('currencySymbol', s.currencySymbol);
      upsertSetting.run('defaultReminderDays', String(s.defaultReminderDays));
    },
  };
}

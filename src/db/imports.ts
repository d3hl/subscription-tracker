import type Database from 'better-sqlite3';

import type {
  Cycle,
  EmailStatus,
  Finding,
  FindingKind,
  FindingState,
  ImportedEmail,
} from '../domain/types.js';

export interface ImportStore {
  findEmail(messageId: string): ImportedEmail | undefined;
  insertEmail(
    e: Omit<
      ImportedEmail,
      'id' | 'status' | 'attempts' | 'extractionJson' | 'error'
    >,
  ): ImportedEmail;
  markRead(id: number, extractionJson: string): void;
  markFailed(id: number, error: string): number;
  upsertFinding(
    draft: Omit<
      Finding,
      'id' | 'previousEmailId' | 'state' | 'notifiedAt' | 'decidedAt'
    >,
  ): Finding;
  openFindings(): Finding[];
  failedEmails(): ImportedEmail[];
  decide(id: number, state: 'accepted' | 'dismissed', at: string): void;
  dismissForSubscription(subId: number, at: string): void;
  unnotified(): Finding[];
  markNotified(ids: number[], at: string): void;
}

interface EmailRow {
  id: number;
  message_id: string;
  sender: string | null;
  sender_domain: string | null;
  subject: string;
  received_at: string;
  status: string;
  attempts: number;
  text: string | null;
  extraction_json: string | null;
  error: string | null;
}

interface FindingRow {
  id: number;
  email_id: number;
  previous_email_id: number | null;
  subscription_id: number | null;
  target_key: string;
  kind: string;
  service: string;
  amount_cents: number | null;
  currency: string | null;
  cycle: string | null;
  effective_date: string | null;
  low_confidence: number;
  cycle_differs: number;
  currency_differs: number;
  state: string;
  notified_at: string | null;
  created_at: string;
  decided_at: string | null;
}

function toEmail(row: EmailRow): ImportedEmail {
  return {
    id: row.id,
    messageId: row.message_id,
    sender: row.sender,
    senderDomain: row.sender_domain,
    subject: row.subject,
    receivedAt: row.received_at,
    status: row.status as EmailStatus,
    attempts: row.attempts,
    text: row.text,
    extractionJson: row.extraction_json,
    error: row.error,
  };
}

function toFinding(row: FindingRow): Finding {
  return {
    id: row.id,
    emailId: row.email_id,
    previousEmailId: row.previous_email_id,
    subscriptionId: row.subscription_id,
    targetKey: row.target_key,
    kind: row.kind as FindingKind,
    service: row.service,
    amountCents: row.amount_cents,
    currency: row.currency,
    cycle: row.cycle as Cycle | null,
    effectiveDate: row.effective_date,
    lowConfidence: row.low_confidence === 1,
    cycleDiffers: row.cycle_differs === 1,
    currencyDiffers: row.currency_differs === 1,
    state: row.state as FindingState,
    notifiedAt: row.notified_at,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

export function createImportStore(db: Database.Database): ImportStore {
  const selectEmailByMessageId = db.prepare(
    'SELECT * FROM imported_emails WHERE message_id = ?',
  );
  const insertEmailRow = db.prepare(`
    INSERT INTO imported_emails (
      message_id, sender, sender_domain, subject, received_at, text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const markReadRow = db.prepare(`
    UPDATE imported_emails
    SET status = 'read', extraction_json = ?, text = NULL
    WHERE id = ?
  `);
  const markFailedRow = db.prepare(`
    UPDATE imported_emails
    SET attempts = attempts + 1,
        status = 'failed',
        error = ?,
        text = CASE WHEN attempts + 1 >= 3 THEN NULL ELSE text END
    WHERE id = ?
  `);
  const selectAttempts = db.prepare(
    'SELECT attempts FROM imported_emails WHERE id = ?',
  );
  const selectFailedEmails = db.prepare(`
    SELECT * FROM imported_emails
    WHERE status = 'failed' AND attempts >= 3
    ORDER BY id
  `);

  const selectOpenFindingForTarget = db.prepare(`
    SELECT * FROM findings
    WHERE kind = ? AND target_key = ? AND state = 'open'
  `);
  const deleteFinding = db.prepare('DELETE FROM findings WHERE id = ?');
  const insertFindingRow = db.prepare(`
    INSERT INTO findings (
      email_id, previous_email_id, subscription_id, target_key, kind, service,
      amount_cents, currency, cycle, effective_date, low_confidence,
      cycle_differs, currency_differs, state, notified_at, created_at,
      decided_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, ?, NULL)
  `);
  const selectFinding = db.prepare('SELECT * FROM findings WHERE id = ?');
  const selectOpenFindings = db.prepare(`
    SELECT * FROM findings WHERE state = 'open' ORDER BY created_at, id
  `);
  const decideFinding = db.prepare(`
    UPDATE findings SET state = ?, decided_at = ?
    WHERE id = ? AND state = 'open'
  `);
  const dismissForSubscriptionRow = db.prepare(`
    UPDATE findings SET state = 'dismissed', decided_at = ?
    WHERE subscription_id = ? AND state = 'open'
  `);
  const selectUnnotified = db.prepare(`
    SELECT * FROM findings
    WHERE state = 'open' AND notified_at IS NULL
    ORDER BY created_at, id
  `);
  const markNotifiedRow = db.prepare(
    'UPDATE findings SET notified_at = ? WHERE id = ?',
  );

  const upsertFindingTx = db.transaction(
    (
      draft: Omit<
        Finding,
        'id' | 'previousEmailId' | 'state' | 'notifiedAt' | 'decidedAt'
      >,
    ): Finding => {
      const existing = selectOpenFindingForTarget.get(
        draft.kind,
        draft.targetKey,
      ) as FindingRow | undefined;

      if (existing) {
        deleteFinding.run(existing.id);
      }

      const result = insertFindingRow.run(
        draft.emailId,
        existing ? existing.email_id : null,
        draft.subscriptionId,
        draft.targetKey,
        draft.kind,
        draft.service,
        draft.amountCents,
        draft.currency,
        draft.cycle,
        draft.effectiveDate,
        draft.lowConfidence ? 1 : 0,
        draft.cycleDiffers ? 1 : 0,
        draft.currencyDiffers ? 1 : 0,
        draft.createdAt,
      );

      return toFinding(
        selectFinding.get(Number(result.lastInsertRowid)) as FindingRow,
      );
    },
  );

  const markFailedTx = db.transaction((id: number, error: string): number => {
    markFailedRow.run(error, id);
    const row = selectAttempts.get(id) as { attempts: number } | undefined;
    if (!row) {
      throw new Error('Imported email not found');
    }
    return row.attempts;
  });

  const markNotifiedTx = db.transaction((ids: number[], at: string) => {
    for (const id of ids) {
      markNotifiedRow.run(at, id);
    }
  });

  return {
    findEmail(messageId: string): ImportedEmail | undefined {
      const row = selectEmailByMessageId.get(messageId) as EmailRow | undefined;
      return row ? toEmail(row) : undefined;
    },

    insertEmail(
      e: Omit<
        ImportedEmail,
        'id' | 'status' | 'attempts' | 'extractionJson' | 'error'
      >,
    ): ImportedEmail {
      insertEmailRow.run(
        e.messageId,
        e.sender,
        e.senderDomain,
        e.subject,
        e.receivedAt,
        e.text,
        new Date().toISOString(),
      );
      return toEmail(
        selectEmailByMessageId.get(e.messageId) as EmailRow,
      );
    },

    markRead(id: number, extractionJson: string): void {
      markReadRow.run(extractionJson, id);
    },

    markFailed(id: number, error: string): number {
      return markFailedTx(id, error);
    },

    upsertFinding(
      draft: Omit<
        Finding,
        'id' | 'previousEmailId' | 'state' | 'notifiedAt' | 'decidedAt'
      >,
    ): Finding {
      return upsertFindingTx(draft);
    },

    openFindings(): Finding[] {
      return (selectOpenFindings.all() as FindingRow[]).map(toFinding);
    },

    failedEmails(): ImportedEmail[] {
      return (selectFailedEmails.all() as EmailRow[]).map(toEmail);
    },

    decide(id: number, state: 'accepted' | 'dismissed', at: string): void {
      decideFinding.run(state, at, id);
    },

    dismissForSubscription(subId: number, at: string): void {
      dismissForSubscriptionRow.run(at, subId);
    },

    unnotified(): Finding[] {
      return (selectUnnotified.all() as FindingRow[]).map(toFinding);
    },

    markNotified(ids: number[], at: string): void {
      markNotifiedTx(ids, at);
    },
  };
}

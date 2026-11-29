import { afterEach, describe, expect, it, vi } from 'vitest';
import nodemailer, { type Transporter } from 'nodemailer';

import type { SmtpConfig } from '../../src/config.js';
import { openDb } from '../../src/db/open.js';
import { createRepo } from '../../src/db/repo.js';
import { emailNotifier, subjectFor } from '../../src/service/notifier.js';
import { createChecker } from '../../src/service/runner.js';

const smtp: SmtpConfig = {
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  user: 'u',
  pass: 'hunter2-secret',
  from: 'subtrack <bot@example.test>',
  to: 'me@example.test',
};

function rejectingTransport(message: string): Pick<Transporter, 'sendMail'> {
  return {
    sendMail: () => Promise.reject(new Error(message)),
  } as unknown as Pick<Transporter, 'sendMail'>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('subjectFor', () => {
  it('subject_for', () => {
    expect(subjectFor('Netflix', 'renews in 3 days (10 Dec) — $15.99')).toBe(
      'Netflix renews in 3 days',
    );
    expect(subjectFor('Google One', 'expires today')).toBe(
      'Google One expires today',
    );
  });
});

describe('emailNotifier', () => {
  it('email_send', async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sendMail = vi.spyOn(transport, 'sendMail');
    const notify = emailNotifier(smtp, 'https://subs.example.test', transport);

    await notify('Netflix', 'renews in 3 days (10 Dec) — $15.99');

    expect(sendMail).toHaveBeenCalledTimes(1);
    const info = (await sendMail.mock.results[0].value) as { message: string };
    const mail = JSON.parse(info.message) as {
      from: { address: string; name: string };
      to: Array<{ address: string; name: string }>;
      subject: string;
      text: string;
    };

    expect(mail.from).toEqual({ address: 'bot@example.test', name: 'subtrack' });
    expect(mail.to).toEqual([{ address: 'me@example.test', name: '' }]);
    expect(mail.subject).toBe('Netflix renews in 3 days');
    expect(mail.text).toBe(
      'Netflix renews in 3 days (10 Dec) — $15.99\n\nOpen the dashboard: https://subs.example.test',
    );

    const plainTransport = nodemailer.createTransport({ jsonTransport: true });
    const plainSend = vi.spyOn(plainTransport, 'sendMail');
    const plainNotify = emailNotifier(smtp, null, plainTransport);

    await plainNotify('Netflix', 'renews in 3 days (10 Dec) — $15.99');

    const plainInfo = (await plainSend.mock.results[0].value) as {
      message: string;
    };
    const plainMail = JSON.parse(plainInfo.message) as { text: string };
    expect(plainMail.text).toBe('Netflix renews in 3 days (10 Dec) — $15.99');
  });

  it('email_failure_rejects', async () => {
    const notify = emailNotifier(
      smtp,
      null,
      rejectingTransport('535 auth failed for u/hunter2-secret'),
    );

    let caught: Error | undefined;
    try {
      await notify('Netflix', 'renews in 3 days (10 Dec)');
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught?.message).toContain('email send failed:');
    expect(caught?.message).not.toContain('hunter2-secret');
    expect(caught?.message).toContain('***');
  });

  it('smtp_failure_records_nothing', async () => {
    const db = openDb(':memory:');
    const repo = createRepo(db);
    const sub = repo.create({
      name: 'Netflix',
      priceCents: 1599,
      cycle: 'monthly',
      nextDate: '2026-12-05',
      autoRenews: true,
      reminderDays: 3,
      category: null,
      notes: null,
    });
    const log = vi.fn();
    const check = createChecker({
      repo,
      notify: emailNotifier(
        smtp,
        null,
        rejectingTransport('535 auth failed for u/hunter2-secret'),
      ),
      now: () => new Date(2026, 11, 7, 10, 0),
      log,
    });

    await expect(check()).resolves.toEqual({
      sent: 0,
      failed: 1,
      skippedQuietHours: false,
    });

    expect(repo.wasSent(sub.id, '2026-12-05')).toBe(false);
    const after = repo.get(sub.id);
    expect(after?.nextDate).toBe('2026-12-05');
    expect(after?.status).toBe('active');

    expect(log).toHaveBeenCalled();
    for (const call of log.mock.calls) {
      for (const argument of call) {
        expect(String(argument)).not.toContain('hunter2-secret');
      }
    }

    db.close();
  });
});

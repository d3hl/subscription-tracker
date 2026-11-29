import { spawn } from 'node:child_process';

import nodemailer, { type Transporter } from 'nodemailer';

import type { SmtpConfig } from '../config.js';

export type Notifier = (title: string, body: string) => Promise<void>;

export function subjectFor(title: string, body: string): string {
  const summaryAt = body.indexOf(' (');
  const summary = summaryAt === -1 ? body : body.slice(0, summaryAt);
  return `${title} ${summary}`;
}

function scrub(message: string, secret: string | null): string {
  if (secret === null || secret === '') {
    return message;
  }
  return message.split(secret).join('***');
}

export function emailNotifier(
  smtp: SmtpConfig,
  publicUrl: string | null,
  transport?: Pick<Transporter, 'sendMail'>,
): Notifier {
  const mailer =
    transport ??
    nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth:
        smtp.user !== null && smtp.pass !== null
          ? { user: smtp.user, pass: smtp.pass }
          : undefined,
    });

  return async (title, body) => {
    const line = `${title} ${body}`;
    const text = publicUrl === null ? line : `${line}\n\nOpen the dashboard: ${publicUrl}`;

    try {
      await mailer.sendMail({
        from: smtp.from,
        to: smtp.to,
        subject: subjectFor(title, body),
        text,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`email send failed: ${scrub(message, smtp.pass)}`);
    }
  };
}

export function notifySend(): Notifier {
  return (title, body) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(
        'notify-send',
        [
          '--urgency=critical',
          '--expire-time=0',
          '--app-name=subtrack',
          title,
          body,
        ],
        { stdio: 'ignore' },
      );

      let settled = false;
      const settle = (finish: () => void): void => {
        if (settled) {
          return;
        }
        settled = true;
        finish();
      };

      child.on('error', (error) => {
        settle(() => reject(error));
      });
      child.on('close', (code) => {
        settle(() => {
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`notify-send exited with code ${code}`));
          }
        });
      });
    });
}

import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../src/config.js';

const PUBLIC_URL = 'http://127.0.0.1:4317';

function env(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { SUBTRACK_PUBLIC_URL: PUBLIC_URL, ...extra };
}

function emailEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return env({
    SUBTRACK_NOTIFIER: 'email',
    SUBTRACK_SMTP_HOST: 'smtp.example.test',
    SUBTRACK_MAIL_FROM: 'subtrack <bot@example.test>',
    SUBTRACK_MAIL_TO: 'me@example.test',
    ...extra,
  });
}

function messageOf(env: NodeJS.ProcessEnv): string {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as Error).message;
  }
  throw new Error('loadConfig did not throw');
}

describe('loadConfig', () => {
  it('config_defaults', () => {
    expect(loadConfig(env())).toEqual({
      host: '127.0.0.1',
      port: 4317,
      notifier: 'notify-send',
      smtp: null,
      publicUrl: PUBLIC_URL,
      import: null,
    });
  });

  it('config_email_full', () => {
    const config = loadConfig(emailEnv());

    expect(config.notifier).toBe('email');
    expect(config.smtp).toEqual({
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      user: null,
      pass: null,
      from: 'subtrack <bot@example.test>',
      to: 'me@example.test',
    });

    const tls = loadConfig(
      emailEnv({
        SUBTRACK_SMTP_PORT: '465',
        SUBTRACK_SMTP_SECURE: 'true',
        SUBTRACK_SMTP_USER: 'u',
        SUBTRACK_SMTP_PASS: 'p',
      }),
    );

    expect(tls.smtp).toEqual({
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      user: 'u',
      pass: 'p',
      from: 'subtrack <bot@example.test>',
      to: 'me@example.test',
    });
  });

  it('config_email_missing', () => {
    for (const variable of [
      'SUBTRACK_SMTP_HOST',
      'SUBTRACK_MAIL_FROM',
      'SUBTRACK_MAIL_TO',
    ]) {
      const missing = emailEnv();
      delete missing[variable];
      expect(() => loadConfig(missing)).toThrow(ConfigError);
      expect(messageOf(missing)).toContain(variable);
    }
  });

  it('config_user_without_pass', () => {
    const userOnly = emailEnv({ SUBTRACK_SMTP_USER: 'u' });
    expect(() => loadConfig(userOnly)).toThrow(ConfigError);
    expect(messageOf(userOnly)).toContain('SUBTRACK_SMTP_PASS');

    const passOnly = emailEnv({ SUBTRACK_SMTP_PASS: 'p' });
    expect(() => loadConfig(passOnly)).toThrow(ConfigError);
    expect(messageOf(passOnly)).toContain('SUBTRACK_SMTP_USER');
  });

  it('config_bad_port', () => {
    for (const value of ['0', '65536', 'abc']) {
      const bad = env({ SUBTRACK_PORT: value });
      expect(() => loadConfig(bad)).toThrow(ConfigError);
      expect(messageOf(bad)).toContain('SUBTRACK_PORT');
    }

    const smtp = emailEnv({ SUBTRACK_SMTP_PORT: 'x' });
    expect(() => loadConfig(smtp)).toThrow(ConfigError);
    expect(messageOf(smtp)).toContain('SUBTRACK_SMTP_PORT');
  });

  it('config_bad_values', () => {
    const notifier = env({ SUBTRACK_NOTIFIER: 'pager' });
    expect(() => loadConfig(notifier)).toThrow(ConfigError);
    expect(messageOf(notifier)).toContain('SUBTRACK_NOTIFIER');

    const secure = emailEnv({ SUBTRACK_SMTP_SECURE: 'yes' });
    expect(() => loadConfig(secure)).toThrow(ConfigError);
    expect(messageOf(secure)).toContain('SUBTRACK_SMTP_SECURE');
  });

  it('config_secret_never_in_message', () => {
    const secret = emailEnv({
      SUBTRACK_SMTP_USER: 'u',
      SUBTRACK_SMTP_PASS: 'hunter2-secret',
    });
    delete secret.SUBTRACK_MAIL_TO;

    const message = messageOf(secret);
    expect(message).toContain('SUBTRACK_MAIL_TO');
    expect(message).not.toContain('hunter2-secret');

    const suppliedValues = ['hunter2-secret', '65536', 'pager', 'yes', 'abc'];
    const messages = [
      messageOf(secret),
      messageOf(env({ SUBTRACK_PORT: '65536' })),
      messageOf(env({ SUBTRACK_NOTIFIER: 'pager' })),
      messageOf(emailEnv({ SUBTRACK_SMTP_SECURE: 'yes' })),
      messageOf(env({ SUBTRACK_PORT: 'abc' })),
    ];
    for (const text of messages) {
      for (const value of suppliedValues) {
        expect(text).not.toContain(value);
      }
    }
  });

  it('config_import_off', () => {
    expect(loadConfig(env()).import).toBeNull();
  });

  it('config_import_partial', () => {
    const hostOnly = env({ SUBTRACK_IMAP_HOST: 'imap.example.test' });
    expect(() => loadConfig(hostOnly)).toThrow(ConfigError);
    const hostMessage = messageOf(hostOnly);
    expect(hostMessage).toContain('SUBTRACK_IMAP_USER');
    expect(hostMessage).toContain('SUBTRACK_IMAP_PASS');
    expect(hostMessage).toContain('SUBTRACK_ANTHROPIC_API_KEY');
    expect(hostMessage).not.toContain('imap.example.test');

    const secretsOnly = env({
      SUBTRACK_IMAP_PASS: 'secret-pass-value',
      SUBTRACK_ANTHROPIC_API_KEY: 'fake-key-value',
    });
    expect(() => loadConfig(secretsOnly)).toThrow(ConfigError);
    const secretsMessage = messageOf(secretsOnly);
    expect(secretsMessage).toContain('SUBTRACK_IMAP_HOST');
    expect(secretsMessage).toContain('SUBTRACK_IMAP_USER');
    expect(secretsMessage).not.toContain('secret-pass-value');
    expect(secretsMessage).not.toContain('fake-key-value');
  });

  it('config_import_full', () => {
    const config = loadConfig(
      env({
        SUBTRACK_IMAP_HOST: 'imap.example.test',
        SUBTRACK_IMAP_USER: 'receipts@example.test',
        SUBTRACK_IMAP_PASS: 'fake-pass',
        SUBTRACK_ANTHROPIC_API_KEY: 'fake-key',
      }),
    );

    expect(config.import).toEqual({
      imap: {
        host: 'imap.example.test',
        port: 993,
        secure: true,
        user: 'receipts@example.test',
        pass: 'fake-pass',
        mailbox: 'subtrack/inbox',
        doneFolder: 'subtrack/processed',
        failedFolder: 'subtrack/failed',
      },
      apiKey: 'fake-key',
      model: 'claude-haiku-5-5',
    });

    const overridden = loadConfig(
      env({
        SUBTRACK_IMAP_HOST: 'imap.example.test',
        SUBTRACK_IMAP_USER: 'receipts@example.test',
        SUBTRACK_IMAP_PASS: 'fake-pass',
        SUBTRACK_ANTHROPIC_API_KEY: 'fake-key',
        SUBTRACK_IMAP_PORT: '143',
        SUBTRACK_IMAP_SECURE: 'false',
        SUBTRACK_IMAP_MAILBOX: 'Receipts',
        SUBTRACK_IMAP_DONE: 'done',
        SUBTRACK_IMPORT_MODEL: 'claude-sonnet-5-5',
      }),
    );

    expect(overridden.import).toEqual({
      imap: {
        host: 'imap.example.test',
        port: 143,
        secure: false,
        user: 'receipts@example.test',
        pass: 'fake-pass',
        mailbox: 'Receipts',
        doneFolder: 'done',
        failedFolder: 'subtrack/failed',
      },
      apiKey: 'fake-key',
      model: 'claude-sonnet-5-5',
    });

    const importEnv = (extra: NodeJS.ProcessEnv) =>
      env({
        SUBTRACK_IMAP_HOST: 'imap.example.test',
        SUBTRACK_IMAP_USER: 'receipts@example.test',
        SUBTRACK_IMAP_PASS: 'fake-pass',
        SUBTRACK_ANTHROPIC_API_KEY: 'fake-key',
        ...extra,
      });

    for (const bad of [
      importEnv({ SUBTRACK_IMAP_SECURE: 'yes' }),
      importEnv({ SUBTRACK_IMAP_PORT: '0' }),
    ]) {
      expect(() => loadConfig(bad)).toThrow(ConfigError);
    }
  });

  it('config_import_rejects_whole_mailbox', () => {
    const importEnv = (mailbox: string) =>
      env({
        SUBTRACK_IMAP_HOST: 'imap.secret-host.example.test',
        SUBTRACK_IMAP_USER: 'secret-user@example.test',
        SUBTRACK_IMAP_PASS: 'secret-pass-value',
        SUBTRACK_ANTHROPIC_API_KEY: 'secret-key-value',
        SUBTRACK_IMAP_MAILBOX: mailbox,
      });

    for (const mailbox of [
      'INBOX',
      'inbox',
      'InBoX',
      '[Gmail]/All Mail',
      '[gmail]/all mail',
      '[Google Mail]/All Mail',
      '[google mail]/all mail',
    ]) {
      const bad = importEnv(mailbox);
      expect(() => loadConfig(bad)).toThrow(ConfigError);
      const message = messageOf(bad);
      expect(message).toContain('SUBTRACK_IMAP_MAILBOX');
      for (const value of [
        'imap.secret-host.example.test',
        'secret-user@example.test',
        'secret-pass-value',
        'secret-key-value',
      ]) {
        expect(message).not.toContain(value);
      }
    }
  });

  it('config_public_url', () => {
    expect(
      loadConfig(env({ SUBTRACK_PUBLIC_URL: 'https://subs.example.test' }))
        .publicUrl,
    ).toBe('https://subs.example.test');
    expect(loadConfig(env({ SUBTRACK_HOST: '0.0.0.0' })).host).toBe('0.0.0.0');
  });

  it('public_url_required', () => {
    const message = messageOf({});

    expect(message).toContain('SUBTRACK_PUBLIC_URL');
    expect(messageOf({ SUBTRACK_PUBLIC_URL: '' })).toContain(
      'SUBTRACK_PUBLIC_URL',
    );
  });

  it('public_url_invalid', () => {
    for (const value of [
      'ftp://subs.example.test',
      'not a url',
      'https://subs.example.test/app',
      'https://subs.example.test/?q=1',
      'https://user:pw@subs.example.test',
    ]) {
      const invalid = env({ SUBTRACK_PUBLIC_URL: value });
      expect(() => loadConfig(invalid)).toThrow(ConfigError);
      const message = messageOf(invalid);
      expect(message).toContain('SUBTRACK_PUBLIC_URL');
      expect(message).not.toContain(value);
    }
  });

  it('public_url_ok', () => {
    for (const value of ['https://subs.example.test', 'https://subs.example.test/']) {
      expect(loadConfig(env({ SUBTRACK_PUBLIC_URL: value })).publicUrl).toBe(
        'https://subs.example.test',
      );
    }
  });

  it('config_empty_is_unset', () => {
    expect(loadConfig(env({ SUBTRACK_PORT: '' })).port).toBe(4317);

    const missingTo = emailEnv({ SUBTRACK_MAIL_TO: '' });
    expect(() => loadConfig(missingTo)).toThrow(ConfigError);
    expect(messageOf(missingTo)).toContain('SUBTRACK_MAIL_TO');
  });

  it('config_error_type', () => {
    const error = new ConfigError('bad config');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ConfigError');
  });
});

import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../src/config.js';

function emailEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    SUBTRACK_NOTIFIER: 'email',
    SUBTRACK_SMTP_HOST: 'smtp.example.test',
    SUBTRACK_MAIL_FROM: 'subtrack <bot@example.test>',
    SUBTRACK_MAIL_TO: 'me@example.test',
    ...extra,
  };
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
    expect(loadConfig({})).toEqual({
      host: '127.0.0.1',
      port: 4317,
      notifier: 'notify-send',
      smtp: null,
      publicUrl: null,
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
      const env = emailEnv();
      delete env[variable];
      expect(() => loadConfig(env)).toThrow(ConfigError);
      expect(messageOf(env)).toContain(variable);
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
      const env = { SUBTRACK_PORT: value };
      expect(() => loadConfig(env)).toThrow(ConfigError);
      expect(messageOf(env)).toContain('SUBTRACK_PORT');
    }

    const smtp = emailEnv({ SUBTRACK_SMTP_PORT: 'x' });
    expect(() => loadConfig(smtp)).toThrow(ConfigError);
    expect(messageOf(smtp)).toContain('SUBTRACK_SMTP_PORT');
  });

  it('config_bad_values', () => {
    const notifier = { SUBTRACK_NOTIFIER: 'pager' };
    expect(() => loadConfig(notifier)).toThrow(ConfigError);
    expect(messageOf(notifier)).toContain('SUBTRACK_NOTIFIER');

    const secure = emailEnv({ SUBTRACK_SMTP_SECURE: 'yes' });
    expect(() => loadConfig(secure)).toThrow(ConfigError);
    expect(messageOf(secure)).toContain('SUBTRACK_SMTP_SECURE');
  });

  it('config_secret_never_in_message', () => {
    const env = emailEnv({
      SUBTRACK_SMTP_USER: 'u',
      SUBTRACK_SMTP_PASS: 'hunter2-secret',
    });
    delete env.SUBTRACK_MAIL_TO;

    const message = messageOf(env);
    expect(message).toContain('SUBTRACK_MAIL_TO');
    expect(message).not.toContain('hunter2-secret');

    const suppliedValues = ['hunter2-secret', '65536', 'pager', 'yes', 'abc'];
    const messages = [
      messageOf(env),
      messageOf({ SUBTRACK_PORT: '65536' }),
      messageOf({ SUBTRACK_NOTIFIER: 'pager' }),
      messageOf(emailEnv({ SUBTRACK_SMTP_SECURE: 'yes' })),
      messageOf({ SUBTRACK_PORT: 'abc' }),
    ];
    for (const text of messages) {
      for (const value of suppliedValues) {
        expect(text).not.toContain(value);
      }
    }
  });

  it('config_public_url', () => {
    expect(
      loadConfig({ SUBTRACK_PUBLIC_URL: 'https://subs.example.test' }).publicUrl,
    ).toBe('https://subs.example.test');
    expect(loadConfig({ SUBTRACK_HOST: '0.0.0.0' }).host).toBe('0.0.0.0');
  });

  it('config_empty_is_unset', () => {
    expect(loadConfig({ SUBTRACK_PORT: '' }).port).toBe(4317);

    const env = emailEnv({ SUBTRACK_MAIL_TO: '' });
    expect(() => loadConfig(env)).toThrow(ConfigError);
    expect(messageOf(env)).toContain('SUBTRACK_MAIL_TO');
  });

  it('config_error_type', () => {
    const error = new ConfigError('bad config');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ConfigError');
  });
});

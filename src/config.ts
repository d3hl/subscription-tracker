export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  pass: string | null;
  from: string;
  to: string;
}

export interface Config {
  host: string;
  port: number;
  notifier: 'notify-send' | 'email';
  smtp: SmtpConfig | null;
  publicUrl: string | null;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function read(env: NodeJS.ProcessEnv, key: string): string | null {
  const value = env[key];
  if (value === undefined || value === '') {
    return null;
  }
  return value;
}

function readPort(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
): number {
  const raw = read(env, key);
  if (raw === null) {
    return fallback;
  }

  const port = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`${key} must be a port number between 1 and 65535`);
  }
  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const host = read(env, 'SUBTRACK_HOST') ?? '127.0.0.1';
  const port = readPort(env, 'SUBTRACK_PORT', 4317);

  const notifier = read(env, 'SUBTRACK_NOTIFIER') ?? 'notify-send';
  if (notifier !== 'notify-send' && notifier !== 'email') {
    throw new ConfigError(
      'SUBTRACK_NOTIFIER must be either notify-send or email',
    );
  }

  let smtp: SmtpConfig | null = null;
  if (notifier === 'email') {
    const smtpHost = read(env, 'SUBTRACK_SMTP_HOST');
    if (smtpHost === null) {
      throw new ConfigError(
        'SUBTRACK_SMTP_HOST is required when SUBTRACK_NOTIFIER=email',
      );
    }

    const from = read(env, 'SUBTRACK_MAIL_FROM');
    if (from === null) {
      throw new ConfigError(
        'SUBTRACK_MAIL_FROM is required when SUBTRACK_NOTIFIER=email',
      );
    }

    const to = read(env, 'SUBTRACK_MAIL_TO');
    if (to === null) {
      throw new ConfigError(
        'SUBTRACK_MAIL_TO is required when SUBTRACK_NOTIFIER=email',
      );
    }

    const smtpPort = readPort(env, 'SUBTRACK_SMTP_PORT', 587);

    const secureRaw = read(env, 'SUBTRACK_SMTP_SECURE') ?? 'false';
    if (secureRaw !== 'true' && secureRaw !== 'false') {
      throw new ConfigError(
        "SUBTRACK_SMTP_SECURE must be either 'true' or 'false'",
      );
    }

    const user = read(env, 'SUBTRACK_SMTP_USER');
    const pass = read(env, 'SUBTRACK_SMTP_PASS');
    if (user !== null && pass === null) {
      throw new ConfigError(
        'SUBTRACK_SMTP_PASS is required when SUBTRACK_SMTP_USER is set',
      );
    }
    if (pass !== null && user === null) {
      throw new ConfigError(
        'SUBTRACK_SMTP_USER is required when SUBTRACK_SMTP_PASS is set',
      );
    }

    smtp = {
      host: smtpHost,
      port: smtpPort,
      secure: secureRaw === 'true',
      user,
      pass,
      from,
      to,
    };
  }

  return {
    host,
    port,
    notifier,
    smtp,
    publicUrl: read(env, 'SUBTRACK_PUBLIC_URL'),
  };
}

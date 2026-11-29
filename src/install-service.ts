import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export function unitFile(opts: {
  nodePath: string;
  mainPath: string;
  workDir: string;
}): string {
  return [
    '[Unit]',
    'Description=Subscription tracker',
    '',
    '[Service]',
    `ExecStart=${opts.nodePath} ${opts.mainPath}`,
    `WorkingDirectory=${opts.workDir}`,
    'EnvironmentFile=-%h/.config/subtrack/env',
    'Restart=on-failure',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

export function envFileTemplate(): string {
  return [
    '# Environment for the subtrack user service.',
    '# This file is read by the service and may hold secrets; keep it private.',
    '# Uncomment a line and set its value, then restart the service.',
    '',
    '# SUBTRACK_HOST=',
    '# SUBTRACK_PORT=',
    '# SUBTRACK_NOTIFIER=',
    '# SUBTRACK_SMTP_HOST=',
    '# SUBTRACK_SMTP_PORT=',
    '# SUBTRACK_SMTP_SECURE=',
    '# SUBTRACK_SMTP_USER=',
    '# SUBTRACK_SMTP_PASS=',
    '# SUBTRACK_MAIL_FROM=',
    '# SUBTRACK_MAIL_TO=',
    '# SUBTRACK_PUBLIC_URL=',
    '# TZ=Asia/Singapore',
    '',
  ].join('\n');
}

export function ensureEnvFile(path: string): boolean {
  mkdirSync(dirname(path), { recursive: true });

  try {
    writeFileSync(path, envFileTemplate(), { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return false;
    }
    throw error;
  }

  chmodSync(path, 0o600);
  return true;
}

export function installService(mainPath: string): void {
  const unitPath = join(
    homedir(),
    '.config',
    'systemd',
    'user',
    'subtrack.service',
  );
  const envPath = join(homedir(), '.config', 'subtrack', 'env');
  const workDir = resolve(dirname(mainPath), '..');

  if (ensureEnvFile(envPath)) {
    console.log(`env file created at ${envPath}`);
  }

  mkdirSync(dirname(unitPath), { recursive: true });
  writeFileSync(
    unitPath,
    unitFile({ nodePath: process.execPath, mainPath, workDir }),
  );

  execFileSync('systemctl', ['--user', 'daemon-reload'], {
    stdio: 'inherit',
  });
  execFileSync(
    'systemctl',
    ['--user', 'enable', '--now', 'subtrack.service'],
    { stdio: 'inherit' },
  );

  console.log(`unit file written to ${unitPath}`);
  console.log(
    'Run "loginctl enable-linger $USER" so subtrack keeps running when you are logged out.',
  );
}

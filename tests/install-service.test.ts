import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  ensureEnvFile,
  envFileTemplate,
  unitFile,
} from '../src/install-service.js';

const temporaryDirs: string[] = [];

function temporaryDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'subtrack-'));
  temporaryDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temporaryDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('unitFile', () => {
  const unit = unitFile({
    nodePath: '/usr/bin/node',
    mainPath: '/x/dist/main.js',
    workDir: '/x',
  });

  it('unit_file: describes the subscription tracker service', () => {
    expect(unit).toContain('Description=Subscription tracker');
    expect(unit).toContain('ExecStart=/usr/bin/node /x/dist/main.js');
    expect(unit).toContain('WorkingDirectory=/x');
    expect(unit).toContain('Restart=on-failure');
    expect(unit).toContain('WantedBy=default.target');
  });

  it('unit_file: has the Unit, Service and Install sections in order', () => {
    const unitAt = unit.indexOf('[Unit]');
    const serviceAt = unit.indexOf('[Service]');
    const installAt = unit.indexOf('[Install]');

    expect(unitAt).toBe(0);
    expect(serviceAt).toBeGreaterThan(unitAt);
    expect(installAt).toBeGreaterThan(serviceAt);
    expect(unit.endsWith('\n')).toBe(true);
  });

  it('unit_file_env: reads the environment file in the Service section', () => {
    const serviceAt = unit.indexOf('[Service]');
    const installAt = unit.indexOf('[Install]');
    const envAt = unit.indexOf('EnvironmentFile=-%h/.config/subtrack/env');

    expect(envAt).toBeGreaterThan(serviceAt);
    expect(envAt).toBeLessThan(installAt);
  });
});

describe('ensureEnvFile', () => {
  it('env_file_created: creates a missing file with mode 0600', () => {
    const root = temporaryDir();
    const path = join(root, 'sub', 'env');

    expect(ensureEnvFile(path)).toBe(true);
    expect(existsSync(dirname(path))).toBe(true);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readFileSync(path, 'utf8')).toBe(envFileTemplate());
  });

  it('env_file_kept: never overwrites an existing file', () => {
    const root = temporaryDir();
    const path = join(root, 'sub', 'env');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, 'SUBTRACK_PORT=5000\n', { flag: 'w' });

    expect(ensureEnvFile(path)).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe('SUBTRACK_PORT=5000\n');
  });
});

describe('envFileTemplate', () => {
  it('env_template: lists every setting commented out', () => {
    const template = envFileTemplate();
    const variables = [
      'SUBTRACK_HOST',
      'SUBTRACK_PORT',
      'SUBTRACK_NOTIFIER',
      'SUBTRACK_SMTP_HOST',
      'SUBTRACK_SMTP_PORT',
      'SUBTRACK_SMTP_SECURE',
      'SUBTRACK_SMTP_USER',
      'SUBTRACK_SMTP_PASS',
      'SUBTRACK_MAIL_FROM',
      'SUBTRACK_MAIL_TO',
      'SUBTRACK_PUBLIC_URL',
    ];

    for (const variable of variables) {
      expect(template).toContain(`# ${variable}=`);
    }
    expect(template).toContain('# TZ=Asia/Singapore');

    for (const line of template.split('\n')) {
      expect(line).not.toMatch(/^[A-Z_]+=/);
    }
  });
});

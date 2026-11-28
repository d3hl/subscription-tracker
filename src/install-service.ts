import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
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
    'Restart=on-failure',
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

export function installService(mainPath: string): void {
  const unitPath = join(
    homedir(),
    '.config',
    'systemd',
    'user',
    'subtrack.service',
  );
  const workDir = resolve(dirname(mainPath), '..');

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
}

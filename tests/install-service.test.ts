import { describe, expect, it } from 'vitest';

import { unitFile } from '../src/install-service.js';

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
});

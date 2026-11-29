import { describe, expect, it, vi } from 'vitest';

import { createThrottle } from '../../src/auth/throttle.js';

const t0 = new Date('2026-12-01T10:00:00Z');

function later(ms: number): Date {
  return new Date(t0.getTime() + ms);
}

function makeThrottle() {
  const sleep = vi.fn(async () => {});
  return { sleep, throttle: createThrottle({ sleep }) };
}

describe('login throttle', () => {
  it('fifth_no_wait', async () => {
    const { sleep, throttle } = makeThrottle();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      throttle.fail('a', t0);
    }

    await throttle.before('a', t0);

    expect(sleep).not.toHaveBeenCalled();
  });

  it('sixth_waits', async () => {
    const { sleep, throttle } = makeThrottle();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      throttle.fail('a', t0);
    }

    await throttle.before('a', t0);

    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  it('window', async () => {
    const { sleep, throttle } = makeThrottle();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      throttle.fail('a', t0);
    }

    await throttle.before('a', later(15 * 60 * 1000 + 1));

    expect(sleep).not.toHaveBeenCalled();
  });

  it('per_key', async () => {
    const { sleep, throttle } = makeThrottle();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      throttle.fail('a', t0);
    }

    await throttle.before('b', t0);

    expect(sleep).not.toHaveBeenCalled();
  });

  it('succeed_resets', async () => {
    const { sleep, throttle } = makeThrottle();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      throttle.fail('a', t0);
    }
    throttle.succeed('a');

    await throttle.before('a', t0);

    expect(sleep).not.toHaveBeenCalled();
  });
});

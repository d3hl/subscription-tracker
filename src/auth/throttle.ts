const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const DELAY_MS = 3000;

export interface Throttle {
  before(key: string, now: Date): Promise<void>;
  fail(key: string, now: Date): void;
  succeed(key: string): void;
}

export interface ThrottleOptions {
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function createThrottle(opts: ThrottleOptions = {}): Throttle {
  const sleep = opts.sleep ?? defaultSleep;
  const failures = new Map<string, number[]>();

  function recent(key: string, now: Date): number[] {
    const cutoff = now.getTime() - WINDOW_MS;
    return (failures.get(key) ?? []).filter((time) => time > cutoff);
  }

  return {
    async before(key: string, now: Date): Promise<void> {
      const times = recent(key, now);
      if (times.length === 0) {
        failures.delete(key);
      } else {
        failures.set(key, times);
      }
      if (times.length >= MAX_FAILURES) {
        await sleep(DELAY_MS);
      }
    },

    fail(key: string, now: Date): void {
      const times = recent(key, now);
      times.push(now.getTime());
      failures.set(key, times);
    },

    succeed(key: string): void {
      failures.delete(key);
    },
  };
}

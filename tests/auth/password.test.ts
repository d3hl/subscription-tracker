import { PassThrough, Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import {
  MIN_PASSWORD_LENGTH,
  hashPassword,
  verifyPassword,
} from '../../src/auth/password.js';
import { createSessionStore } from '../../src/auth/sessions.js';
import { createPrompter, runSetPassword } from '../../src/cli/set-password.js';
import { openDb } from '../../src/db/open.js';

describe('password hashing', () => {
  it('hash_roundtrip', () => {
    const hash = hashPassword('correct horse battery');

    expect(verifyPassword('correct horse battery', hash)).toBe(true);
    expect(verifyPassword('wrong horse battery', hash)).toBe(false);
  });

  it('hash_format', () => {
    expect(hashPassword('correct horse battery')).toMatch(
      /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/,
    );
  });

  it('hash_salted', () => {
    expect(hashPassword('correct horse battery')).not.toBe(
      hashPassword('correct horse battery'),
    );
  });

  it('verify_malformed', () => {
    expect(verifyPassword('x', 'garbage')).toBe(false);
    expect(verifyPassword('x', 'scrypt$zz$zz')).toBe(false);
  });

  it('min_length', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
  });
});

describe('runSetPassword', () => {
  const t0 = new Date('2026-12-01T10:00:00Z');
  const password = 'correct horse battery';

  function harness(answers: string[]) {
    const db = openDb(':memory:');
    const store = createSessionStore(db);
    const printed: string[] = [];
    const prompts: string[] = [];
    const queued = [...answers];

    return {
      db,
      store,
      printed,
      prompts,
      deps: {
        store,
        ask: async (prompt: string): Promise<string> => {
          prompts.push(prompt);
          return queued.shift() ?? '';
        },
        print: (line: string): void => {
          printed.push(line);
        },
        now: (): Date => t0,
      },
    };
  }

  it('set_ok', async () => {
    const h = harness([password, password]);
    h.store.setPassword('old password 123', t0);
    const existing = h.store.create(t0);

    const code = await runSetPassword(h.deps);

    expect(code).toBe(0);
    expect(h.printed).toEqual(['Password set. All sessions signed out.']);
    const stored = h.store.getPasswordHash();
    expect(stored).not.toBeNull();
    expect(verifyPassword(password, stored ?? '')).toBe(true);
    expect(h.store.check(existing, t0)).toBe(false);
    h.db.close();
  });

  it('mismatch', async () => {
    const h = harness([password, 'different horse battery']);

    const code = await runSetPassword(h.deps);

    expect(code).toBe(1);
    expect(h.printed).toEqual(['Passwords do not match.']);
    expect(h.store.getPasswordHash()).toBeNull();
    h.db.close();
  });

  it('too_short', async () => {
    const h = harness(['elevenchars', 'elevenchars']);

    const code = await runSetPassword(h.deps);

    expect(code).toBe(1);
    expect(h.printed).toEqual(['Password must be at least 12 characters.']);
    expect(h.store.getPasswordHash()).toBeNull();
    h.db.close();
  });

  it('no_echo', async () => {
    const h = harness([password, password]);

    await runSetPassword(h.deps);

    for (const line of h.printed) {
      expect(line).not.toContain(password);
    }
    h.db.close();
  });
});

describe('createPrompter', () => {
  const t0 = new Date('2026-12-01T10:00:00Z');
  const password = 'correct horse battery';

  function harness(tty = false) {
    const db = openDb(':memory:');
    const store = createSessionStore(db);
    const printed: string[] = [];
    const input = new PassThrough();
    if (tty) {
      (input as PassThrough & { isTTY?: boolean }).isTTY = true;
    }
    const chunks: string[] = [];
    const output = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });
    const prompter = createPrompter(
      input as NodeJS.ReadableStream & { isTTY?: boolean },
      output,
    );

    return {
      db,
      store,
      printed,
      input,
      chunks,
      prompter,
      deps: {
        store,
        ask: prompter.ask,
        print: (line: string): void => {
          printed.push(line);
        },
        now: (): Date => t0,
      },
    };
  }

  it('piped_two_lines', async () => {
    const h = harness();

    h.input.write(`${password}\n${password}\n`);
    h.input.end();

    const code = await runSetPassword(h.deps);
    h.prompter.close();

    expect(code).toBe(0);
    expect(h.printed).toEqual(['Password set. All sessions signed out.']);
    const stored = h.store.getPasswordHash();
    expect(stored).not.toBeNull();
    expect(verifyPassword(password, stored ?? '')).toBe(true);
    const text = h.chunks.join('');
    expect(text).toContain('New password: ');
    expect(text).toContain('Repeat password: ');
    expect(text).not.toContain(password);
    h.db.close();
  });

  it('tty_two_lines_one_chunk', async () => {
    const h = harness(true);

    const run = runSetPassword(h.deps);
    h.input.write(`${password}\r${password}\r`);
    const code = await run;
    h.prompter.close();

    expect(code).toBe(0);
    expect(h.printed).toEqual(['Password set. All sessions signed out.']);
    const stored = h.store.getPasswordHash();
    expect(stored).not.toBeNull();
    expect(verifyPassword(password, stored ?? '')).toBe(true);
    const text = h.chunks.join('');
    expect(text).toContain('New password: ');
    expect(text).toContain('Repeat password: ');
    expect(text).not.toContain(password);
    h.db.close();
  });

  it('piped_mismatch', async () => {
    const h = harness();

    h.input.write(`${password}\ncorrect horse batterx\n`);
    h.input.end();

    const code = await runSetPassword(h.deps);
    h.prompter.close();

    expect(code).toBe(1);
    expect(h.printed).toEqual(['Passwords do not match.']);
    expect(h.store.getPasswordHash()).toBeNull();
    h.db.close();
  });

  it('piped_eof', async () => {
    const h = harness();

    h.input.write(`${password}\n`);
    h.input.end();

    const code = await runSetPassword(h.deps);
    h.prompter.close();

    expect(code).toBe(1);
    expect(h.printed).toEqual(['Passwords do not match.']);
    expect(h.store.getPasswordHash()).toBeNull();
    h.db.close();
  });
});

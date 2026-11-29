import { createInterface } from 'node:readline';

import { MIN_PASSWORD_LENGTH } from '../auth/password.js';
import type { SessionStore } from '../auth/sessions.js';

export interface SetPasswordDeps {
  store: SessionStore;
  ask: (prompt: string) => Promise<string>;
  print: (line: string) => void;
  now: () => Date;
}

interface MutableOutput {
  _writeToOutput: (text: string) => void;
}

export interface Prompter {
  ask(prompt: string): Promise<string>;
  close(): void;
}

export async function runSetPassword(deps: SetPasswordDeps): Promise<number> {
  const first = await deps.ask('New password: ');
  const second = await deps.ask('Repeat password: ');

  if (first !== second) {
    deps.print('Passwords do not match.');
    return 1;
  }
  if (first.length < MIN_PASSWORD_LENGTH) {
    deps.print('Password must be at least 12 characters.');
    return 1;
  }

  deps.store.setPassword(first, deps.now());
  deps.print('Password set. All sessions signed out.');
  return 0;
}

export function createPrompter(
  input: NodeJS.ReadableStream & { isTTY?: boolean },
  output: NodeJS.WritableStream,
): Prompter {
  const terminal = Boolean(input.isTTY);
  const lines: string[] = [];
  const waiters: Array<(line: string) => void> = [];
  let closed = false;
  let muted = false;

  const rl = createInterface(
    terminal ? { input, output, terminal: true } : { input, terminal: false },
  );
  const mutable = rl as unknown as MutableOutput;
  const echo = mutable._writeToOutput;

  function nextLine(line: string): void {
    if (terminal) {
      mutable._writeToOutput = echo;
      muted = false;
      output.write('\n');
    }
    const waiter = waiters.shift();
    if (waiter !== undefined) {
      waiter(line);
    } else {
      lines.push(line);
    }
  }

  rl.on('line', nextLine);
  rl.on('close', () => {
    closed = true;
    if (terminal && muted) {
      mutable._writeToOutput = echo;
      muted = false;
    }
    while (waiters.length > 0) {
      waiters.shift()?.('');
    }
  });

  return {
    ask(prompt: string): Promise<string> {
      output.write(prompt);

      const queued = lines.shift();
      if (queued !== undefined) {
        return Promise.resolve(queued);
      }
      if (closed) {
        return Promise.resolve('');
      }

      if (terminal && !muted) {
        mutable._writeToOutput = () => {};
        muted = true;
      }

      return new Promise((resolve) => {
        waiters.push(resolve);
      });
    },

    close(): void {
      rl.close();
    },
  };
}

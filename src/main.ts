import { fileURLToPath } from 'node:url';

import { serve } from '@hono/node-server';

import { defaultDbPath, openDb } from './db/open.js';
import { createRepo } from './db/repo.js';
import { installService } from './install-service.js';
import { notifySend } from './service/notifier.js';
import { createChecker } from './service/runner.js';
import { startScheduler } from './service/scheduler.js';
import { createApp } from './web/app.js';

const DEFAULT_PORT = 4317;

function parsePort(raw: string | undefined): number | null {
  if (raw === undefined) {
    return DEFAULT_PORT;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return port;
}

function run(): void {
  const port = parsePort(process.env.SUBTRACK_PORT);
  if (port === null) {
    console.error('SUBTRACK_PORT must be a port number between 1 and 65535');
    process.exit(1);
  }

  const db = openDb(defaultDbPath(process.env));
  const repo = createRepo(db);
  const checker = createChecker({
    repo,
    notify: notifySend(),
    now: () => new Date(),
    log: (message) => console.error(message),
  });

  let scheduler: { stop(): void } | undefined;

  const server = serve(
    {
      fetch: createApp({ repo, now: () => new Date() }).fetch,
      hostname: '127.0.0.1',
      port,
    },
    () => {
      scheduler = startScheduler(checker);
      console.log(`subtrack listening on http://127.0.0.1:${port}`);
    },
  );

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(
        `Port ${port} is in use — is subtrack already running? (systemctl --user status subtrack)`,
      );
      db.close();
      process.exit(1);
    }
    throw error;
  });

  const shutdown = (): void => {
    scheduler?.stop();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (process.argv[2] === 'install-service') {
  installService(fileURLToPath(import.meta.url));
} else {
  run();
}

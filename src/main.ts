import { fileURLToPath } from 'node:url';

import { serve } from '@hono/node-server';

import { createSessionStore } from './auth/sessions.js';
import { createPrompter, runSetPassword } from './cli/set-password.js';
import { type Config, ConfigError, loadConfig } from './config.js';
import { defaultDbPath, openDb } from './db/open.js';
import { createRepo } from './db/repo.js';
import { installService } from './install-service.js';
import { type Notifier, emailNotifier, notifySend } from './service/notifier.js';
import { createChecker } from './service/runner.js';
import { startScheduler } from './service/scheduler.js';
import { createApp } from './web/app.js';

function configFromEnv(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

function notifierFor(config: Config): Notifier {
  if (config.notifier === 'email') {
    if (config.smtp === null) {
      throw new Error('email notifications require SMTP configuration');
    }
    return emailNotifier(config.smtp, config.publicUrl);
  }
  return notifySend();
}

async function setPassword(): Promise<void> {
  const db = openDb(defaultDbPath(process.env));
  const prompter = createPrompter(process.stdin, process.stdout);
  try {
    const code = await runSetPassword({
      store: createSessionStore(db),
      ask: prompter.ask,
      print: (line) => console.log(line),
      now: () => new Date(),
    });
    process.exitCode = code;
  } finally {
    prompter.close();
    db.close();
  }
}

function run(): void {
  const config = configFromEnv();

  const db = openDb(defaultDbPath(process.env));
  const repo = createRepo(db);
  const sessions = createSessionStore(db);
  const checker = createChecker({
    repo,
    notify: notifierFor(config),
    now: () => new Date(),
    log: (message) => console.error(message),
  });

  let scheduler: { stop(): void } | undefined;

  const server = serve(
    {
      fetch: createApp({
        repo,
        now: () => new Date(),
        sessions,
        publicUrl: config.publicUrl,
      }).fetch,
      hostname: config.host,
      port: config.port,
    },
    () => {
      scheduler = startScheduler(checker);
      console.log(
        `subtrack listening on http://${config.host}:${config.port}`,
      );
    },
  );

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(
        `Port ${config.port} is in use — is subtrack already running? (systemctl --user status subtrack)`,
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
} else if (process.argv[2] === 'set-password') {
  setPassword().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
} else {
  run();
}

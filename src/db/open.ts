import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import Database from 'better-sqlite3';

import { migrate } from './migrations.js';

export function defaultDbPath(env: NodeJS.ProcessEnv): string {
  if (env.SUBTRACK_DB) {
    return env.SUBTRACK_DB;
  }
  if (env.XDG_DATA_HOME) {
    return join(env.XDG_DATA_HOME, 'subtrack', 'subtrack.db');
  }
  return join(env.HOME ?? homedir(), '.local', 'share', 'subtrack', 'subtrack.db');
}

export function openDb(path: string): Database.Database {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }

  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  migrate(db);
  return db;
}

import { createHash, randomBytes } from 'node:crypto';

import type Database from 'better-sqlite3';

import { hashPassword } from './password.js';

export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;
const PASSWORD_HASH_KEY = 'password_hash';

export interface SessionStore {
  getPasswordHash(): string | null;
  setPassword(password: string, now: Date): void;
  create(now: Date): string;
  check(token: string, now: Date): boolean;
  destroy(token: string): void;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function expiresAt(now: Date): string {
  return new Date(now.getTime() + SESSION_MS).toISOString();
}

export function createSessionStore(db: Database.Database): SessionStore {
  const selectSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
  const upsertSetting = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );
  const deleteSessions = db.prepare('DELETE FROM sessions');
  const insertSession = db.prepare(
    'INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)',
  );
  const selectSession = db.prepare(
    'SELECT expires_at FROM sessions WHERE token_hash = ?',
  );
  const updateExpiry = db.prepare(
    'UPDATE sessions SET expires_at = ? WHERE token_hash = ?',
  );
  const deleteSession = db.prepare(
    'DELETE FROM sessions WHERE token_hash = ?',
  );

  const savePassword = db.transaction((password: string) => {
    upsertSetting.run(PASSWORD_HASH_KEY, hashPassword(password));
    deleteSessions.run();
  });

  return {
    getPasswordHash(): string | null {
      const row = selectSetting.get(PASSWORD_HASH_KEY) as
        | { value: string | null }
        | undefined;
      return row?.value ?? null;
    },

    setPassword(password: string, _now: Date): void {
      savePassword(password);
    },

    create(now: Date): string {
      const token = randomBytes(TOKEN_BYTES).toString('base64url');
      insertSession.run(hashToken(token), now.toISOString(), expiresAt(now));
      return token;
    },

    check(token: string, now: Date): boolean {
      const tokenHash = hashToken(token);
      const row = selectSession.get(tokenHash) as
        | { expires_at: string }
        | undefined;
      if (row === undefined) {
        return false;
      }
      if (new Date(row.expires_at).getTime() <= now.getTime()) {
        deleteSession.run(tokenHash);
        return false;
      }

      updateExpiry.run(expiresAt(now), tokenHash);
      return true;
    },

    destroy(token: string): void {
      deleteSession.run(hashToken(token));
    },
  };
}

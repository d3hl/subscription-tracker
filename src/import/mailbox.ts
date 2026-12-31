import { ImapFlow, type ImapFlowOptions } from 'imapflow';

import type { ImportConfig } from '../config.js';

export interface RawMessage {
  uid: number;
  source: Buffer;
}

export interface Mailbox {
  list(limit: number): Promise<RawMessage[]>;
  move(uid: number, folder: string): Promise<void>;
  close(): Promise<void>;
}

export interface ImapClient {
  on(event: 'error', listener: (error: Error) => void): unknown;
  connect(): Promise<void>;
  getMailboxLock(
    path: string | string[],
  ): Promise<{ path: string; release(): void }>;
  fetch(
    range: string,
    query: { uid?: boolean; source?: boolean },
    options?: { uid?: boolean },
  ): AsyncIterable<{ uid: number; source?: Buffer }>;
  mailboxCreate(
    path: string | string[],
  ): Promise<{ path: string; created: boolean }>;
  messageMove(
    range: string,
    destination: string | string[],
    options?: { uid?: boolean },
  ): Promise<unknown>;
  logout(): Promise<void>;
}

export type CreateImapClient = (options: ImapFlowOptions) => ImapClient;

export async function openImapMailbox(
  cfg: ImportConfig['imap'],
  createClient: CreateImapClient = (options) => new ImapFlow(options),
): Promise<Mailbox> {
  const client = createClient({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    logger: false,
  });

  client.on('error', () => {});
  await client.connect();

  let lock: { path: string; release(): void };
  try {
    lock = await client.getMailboxLock(cfg.mailbox);
  } catch (error) {
    try {
      await client.logout();
    } catch {
      // Keep the original mailbox open error.
    }
    throw error;
  }

  let closed = false;

  return {
    async list(limit: number): Promise<RawMessage[]> {
      if (limit <= 0) {
        return [];
      }

      const uids: number[] = [];
      for await (const message of client.fetch(
        '1:*',
        { uid: true },
        { uid: true },
      )) {
        uids.push(message.uid);
      }
      uids.sort((a, b) => a - b);
      const selected = uids.slice(0, limit);
      if (selected.length === 0) {
        return [];
      }

      const first = selected[0]!;
      const last = selected[selected.length - 1]!;
      const range = selected.length === 1 ? String(first) : `${first}:${last}`;
      const sources = new Map<number, Buffer>();
      for await (const message of client.fetch(
        range,
        { uid: true, source: true },
        { uid: true },
      )) {
        if (message.source !== undefined) {
          sources.set(message.uid, message.source);
        }
      }

      return selected.map((uid) => {
        const source = sources.get(uid);
        if (source === undefined) {
          throw new Error(`IMAP message source missing for UID ${uid}`);
        }
        return { uid, source };
      });
    },

    async move(uid: number, folder: string): Promise<void> {
      await client.mailboxCreate(folder);
      const result = await client.messageMove(String(uid), folder, {
        uid: true,
      });
      if (result === false) {
        throw new Error(`IMAP move failed for UID ${uid}`);
      }
    },

    async close(): Promise<void> {
      if (closed) {
        return;
      }
      closed = true;
      try {
        lock.release();
      } finally {
        await client.logout();
      }
    },
  };
}

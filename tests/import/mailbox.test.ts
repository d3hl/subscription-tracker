import { EventEmitter } from 'node:events';
import type { ImapFlowOptions } from 'imapflow';
import { describe, expect, it } from 'vitest';

import type { ImportConfig } from '../../src/config.js';
import {
  openImapMailbox,
  type ImapClient,
} from '../../src/import/mailbox.js';

const CFG: ImportConfig['imap'] = {
  host: 'imap.example.test',
  port: 993,
  secure: true,
  user: 'receipts@example.test',
  pass: 'fake-secret-pass',
  mailbox: 'subtrack/inbox',
  doneFolder: 'subtrack/processed',
  failedFolder: 'subtrack/failed',
};

interface FakeMessage {
  uid: number;
  source: Buffer;
}

interface FetchCall {
  range: string;
  query: Record<string, unknown>;
  options: unknown;
}

class FakeClient extends EventEmitter {
  messages: FakeMessage[];
  folders = new Set<string>([CFG.mailbox]);
  connected = false;
  openedMailboxes: string[] = [];
  lockReleases = 0;
  logoutCount = 0;
  createdFolders: string[] = [];
  createCalls: string[] = [];
  moves: Array<{ range: string; folder: string; uid: boolean }> = [];
  events: string[] = [];
  sourceDownloads: number[] = [];
  fetchCalls: FetchCall[] = [];
  fetchError: Error | null = null;
  moveResult: unknown = true;

  constructor(messages: FakeMessage[] = [], folders: string[] = []) {
    super();
    this.messages = messages.map((message) => ({ ...message }));
    for (const folder of folders) {
      this.folders.add(folder);
    }
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  async getMailboxLock(path: string) {
    this.openedMailboxes.push(path);
    return {
      path,
      release: () => {
        this.lockReleases += 1;
      },
    };
  }

  private selected(range: string, byUid: boolean): FakeMessage[] {
    const sorted = [...this.messages].sort((a, b) => a.uid - b.uid);
    const entries = sorted.map((message, index) => ({
      key: byUid ? message.uid : index + 1,
      message,
    }));
    const result: FakeMessage[] = [];

    for (const part of range.split(',')) {
      const [startRaw, endRaw] = part.split(':');
      const start = Number(startRaw);
      if (endRaw === undefined) {
        const found = entries.find((entry) => entry.key === start);
        if (found) {
          result.push(found.message);
        }
        continue;
      }
      const end =
        endRaw === '*'
          ? (entries.at(-1)?.key ?? start)
          : Number(endRaw);
      for (const entry of entries) {
        if (entry.key >= start && entry.key <= end) {
          result.push(entry.message);
        }
      }
    }

    return result;
  }

  async *fetch(
    range: string,
    query: { uid?: boolean; source?: boolean } = {},
    options: { uid?: boolean } = {},
  ) {
    this.fetchCalls.push({ range, query, options });
    if (this.fetchError) {
      throw this.fetchError;
    }

    const byUid = options.uid === true;
    for (const message of this.selected(range, byUid)) {
      if (query.source) {
        this.sourceDownloads.push(message.uid);
        yield { uid: message.uid, source: Buffer.from(message.source) };
      } else {
        yield { uid: message.uid };
      }
    }
  }

  async mailboxCreate(folder: string) {
    this.createCalls.push(folder);
    if (this.folders.has(folder)) {
      return { path: folder, created: false };
    }
    this.folders.add(folder);
    this.createdFolders.push(folder);
    this.events.push(`create:${folder}`);
    return { path: folder, created: true };
  }

  async messageMove(
    range: string,
    folder: string,
    options: { uid?: boolean } = {},
  ) {
    const uid = options.uid === true;
    this.moves.push({ range, folder, uid });
    if (!uid || !this.folders.has(folder)) {
      return false;
    }
    const numericUid = Number(range);
    if (!this.messages.some((message) => message.uid === numericUid)) {
      return false;
    }
    this.events.push(`move:${numericUid}:${folder}`);
    this.messages = this.messages.filter(
      (message) => message.uid !== numericUid,
    );
    if (this.moveResult !== true) {
      return this.moveResult;
    }
    return {
      path: CFG.mailbox,
      destination: folder,
      uidMap: new Map([[numericUid, numericUid]]),
    };
  }

  async logout(): Promise<void> {
    this.logoutCount += 1;
  }
}

function asFactory(fake: FakeClient) {
  return () => fake as unknown as ImapClient;
}

describe('openImapMailbox', () => {
  it('creates the client from configuration with logging disabled', async () => {
    const fake = new FakeClient();
    let options: ImapFlowOptions | undefined;

    const mailbox = await openImapMailbox(CFG, (received) => {
      options = received;
      return fake as unknown as ImapClient;
    });

    expect(options).toEqual({
      host: 'imap.example.test',
      port: 993,
      secure: true,
      auth: {
        user: 'receipts@example.test',
        pass: 'fake-secret-pass',
      },
      logger: false,
    });
    expect(fake.connected).toBe(true);
    await mailbox.close();
  });

  it('lists the lowest UIDs first and downloads only their source', async () => {
    const fake = new FakeClient([
      { uid: 30, source: Buffer.from('message 30') },
      { uid: 10, source: Buffer.from('message 10') },
      { uid: 40, source: Buffer.from('message 40') },
      { uid: 20, source: Buffer.from('message 20') },
    ]);
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    const messages = await mailbox.list(2);

    expect(fake.openedMailboxes).toEqual(['subtrack/inbox']);
    expect(messages.map((message) => message.uid)).toEqual([10, 20]);
    expect(messages.map((message) => message.source.toString())).toEqual([
      'message 10',
      'message 20',
    ]);
    expect(fake.sourceDownloads).toEqual([10, 20]);
    await mailbox.close();
  });

  it('returns an empty list for an empty mailbox', async () => {
    const fake = new FakeClient();
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    expect(await mailbox.list(20)).toEqual([]);
    expect(fake.sourceDownloads).toEqual([]);
    await mailbox.close();
  });

  it('moves by UID and creates a missing folder first', async () => {
    const fake = new FakeClient([
      { uid: 7, source: Buffer.from('message 7') },
      { uid: 42, source: Buffer.from('message 42') },
      { uid: 99, source: Buffer.from('message 99') },
    ]);
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    await mailbox.move(42, 'subtrack/processed');

    expect(fake.createdFolders).toEqual(['subtrack/processed']);
    expect(fake.moves).toEqual([
      { range: '42', folder: 'subtrack/processed', uid: true },
    ]);
    expect(fake.events).toEqual([
      'create:subtrack/processed',
      'move:42:subtrack/processed',
    ]);
    await mailbox.close();
  });

  it('moves into an existing folder without creating it again', async () => {
    const fake = new FakeClient(
      [{ uid: 42, source: Buffer.from('message 42') }],
      ['subtrack/processed'],
    );
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    await mailbox.move(42, 'subtrack/processed');

    expect(fake.createdFolders).toEqual([]);
    expect(fake.moves).toEqual([
      { range: '42', folder: 'subtrack/processed', uid: true },
    ]);
    await mailbox.close();
  });

  it('throws when messageMove returns false', async () => {
    const fake = new FakeClient([
      { uid: 42, source: Buffer.from('message 42') },
    ]);
    fake.moveResult = false;
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    await expect(mailbox.move(42, 'subtrack/processed')).rejects.toThrow();
    expect(fake.moves).toHaveLength(1);
    await mailbox.close();
  });

  it('releases the mailbox lock and logs out', async () => {
    const fake = new FakeClient();
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    await mailbox.close();

    expect(fake.lockReleases).toBe(1);
    expect(fake.logoutCount).toBe(1);
  });

  it('releases the mailbox lock and logs out after an earlier call failed', async () => {
    const fake = new FakeClient([
      { uid: 10, source: Buffer.from('message 10') },
    ]);
    const mailbox = await openImapMailbox(CFG, asFactory(fake));
    fake.fetchError = new Error('connection dropped');

    await expect(mailbox.list(10)).rejects.toThrow('connection dropped');
    await mailbox.close();

    expect(fake.lockReleases).toBe(1);
    expect(fake.logoutCount).toBe(1);
  });

  it('listens for client error events and rejects the running call', async () => {
    const fake = new FakeClient([
      { uid: 10, source: Buffer.from('message 10') },
    ]);
    const mailbox = await openImapMailbox(CFG, asFactory(fake));

    expect(() => fake.emit('error', new Error('connection lost'))).not.toThrow();
    fake.fetchError = new Error('connection lost');
    await expect(mailbox.list(10)).rejects.toThrow('connection lost');
    await mailbox.close();
  });
});

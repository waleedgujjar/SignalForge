import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    inboxPlacementTest: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
    inboxPlacementResult: { update: vi.fn(), findFirst: vi.fn() },
  },
}));
vi.mock('@signalforge/database', () => ({ prisma }));

import {
  PlacementTestService,
  classifySeedProvider,
  normalizeSeedList,
  summarizeResults,
} from './placement-service.js';

const noMx = async () => {
  throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' });
};

beforeEach(() => vi.clearAllMocks());

describe('classifySeedProvider', () => {
  it('recognises consumer providers by domain', async () => {
    expect(await classifySeedProvider('a@gmail.com', noMx)).toBe('GMAIL');
    expect(await classifySeedProvider('a@hotmail.com', noMx)).toBe('OUTLOOK');
    expect(await classifySeedProvider('a@yahoo.com', noMx)).toBe('YAHOO');
    expect(await classifySeedProvider('a@icloud.com', noMx)).toBe('ICLOUD');
  });

  it('classifies custom domains by MX host', async () => {
    expect(await classifySeedProvider('a@acme.com', async () => [{ exchange: 'aspmx.l.google.com' }])).toBe('GOOGLE_WORKSPACE');
    expect(
      await classifySeedProvider('a@corp.com', async () => [{ exchange: 'corp-com.mail.protection.outlook.com' }]),
    ).toBe('MICROSOFT_365');
    expect(await classifySeedProvider('a@other.com', async () => [{ exchange: 'mx1.hostinger.com' }])).toBe('OTHER');
    expect(await classifySeedProvider('a@nowhere.test', noMx)).toBe('OTHER');
  });
});

describe('normalizeSeedList', () => {
  it('trims, lowercases and de-duplicates', () => {
    expect(normalizeSeedList([' A@Gmail.com', 'a@gmail.com', 'b@outlook.com '])).toEqual(['a@gmail.com', 'b@outlook.com']);
  });

  it('rejects invalid addresses, empty lists and more than 10 seeds', () => {
    expect(() => normalizeSeedList(['not-an-email'])).toThrow(/Invalid seed/);
    expect(() => normalizeSeedList(['', '  '])).toThrow(/at least one/);
    expect(() => normalizeSeedList(Array.from({ length: 11 }, (_, i) => `s${i}@gmail.com`))).toThrow(/At most 10/);
  });
});

describe('summarizeResults', () => {
  it('counts only reported folders and groups Gmail tabs as inbox', () => {
    const counts = summarizeResults([
      { sendStatus: 'SENT', observedFolder: 'PRIMARY' },
      { sendStatus: 'SENT', observedFolder: 'PROMOTIONS' },
      { sendStatus: 'SENT', observedFolder: 'SPAM' },
      { sendStatus: 'SENT', observedFolder: 'NOT_RECEIVED' },
      { sendStatus: 'SENT', observedFolder: 'UNREPORTED' },
      { sendStatus: 'FAILED', observedFolder: 'UNREPORTED' },
    ]);
    expect(counts).toEqual({ total: 6, sent: 5, failed: 1, reported: 4, inbox: 2, spam: 2, other: 0 });
  });
});

describe('PlacementTestService.createAndSend', () => {
  const input = {
    workspaceId: 'ws',
    mailboxId: 'mb',
    fromEmail: 'waleed@rankologic.com',
    subject: 'Quick introduction',
    body: 'Hi there',
    trackOpens: false,
    seedEmails: ['a@gmail.com', 'b@gmail.com'],
  };

  it('records SENT and FAILED per seed without stopping at the first failure', async () => {
    prisma.inboxPlacementTest.create.mockResolvedValueOnce({
      id: 't1',
      results: [
        { id: 'r1', seedEmail: 'a@gmail.com' },
        { id: 'r2', seedEmail: 'b@gmail.com' },
      ],
    });
    prisma.inboxPlacementTest.findFirst.mockResolvedValueOnce({ id: 't1', results: [] });
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('550 rejected'))
      .mockResolvedValueOnce({ messageId: '<m2@rankologic.com>' });

    await new PlacementTestService(noMx).createAndSend(input, send);

    expect(send).toHaveBeenCalledTimes(2);
    expect(prisma.inboxPlacementResult.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { sendStatus: 'FAILED', sendError: '550 rejected' },
    });
    expect(prisma.inboxPlacementResult.update).toHaveBeenCalledWith({
      where: { id: 'r2' },
      data: expect.objectContaining({ sendStatus: 'SENT', messageId: '<m2@rankologic.com>' }),
    });
  });

  it('refuses to use the sending mailbox as its own seed', async () => {
    await expect(
      new PlacementTestService(noMx).createAndSend({ ...input, seedEmails: ['Waleed@rankologic.com'] }, vi.fn()),
    ).rejects.toThrow(/sending mailbox itself/);
    expect(prisma.inboxPlacementTest.create).not.toHaveBeenCalled();
  });
});

describe('PlacementTestService.report', () => {
  it('only updates results that belong to the workspace', async () => {
    prisma.inboxPlacementResult.findFirst.mockResolvedValueOnce(null);
    await expect(new PlacementTestService(noMx).report('ws', 't1', 'r1', 'SPAM')).rejects.toThrow(/not found/);
    expect(prisma.inboxPlacementResult.update).not.toHaveBeenCalled();
  });

  it('stores the observed folder with a timestamp', async () => {
    prisma.inboxPlacementResult.findFirst.mockResolvedValueOnce({ id: 'r1' });
    await new PlacementTestService(noMx).report('ws', 't1', 'r1', 'SPAM', ' landed in spam ');
    expect(prisma.inboxPlacementResult.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { observedFolder: 'SPAM', reportedAt: expect.any(Date), note: 'landed in spam' },
    });
  });
});

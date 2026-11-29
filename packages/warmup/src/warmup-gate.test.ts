import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    domainHealthCheck: { findUnique: vi.fn() },
    mailboxHealth: { findUnique: vi.fn() },
    warmupRecipient: { count: vi.fn() },
    emailWarmupConfig: { aggregate: vi.fn() },
    inboxPlacementTest: { findMany: vi.fn() },
  },
}));
vi.mock('@signalforge/database', () => ({ prisma }));

import { getDomainAuthHold, getPlacementHold, getRecipientPoolHold, getReputationHold } from './warmup-gate.js';

beforeEach(() => vi.clearAllMocks());

describe('getDomainAuthHold', () => {
  it('holds when DKIM is FAIL for the domain', async () => {
    prisma.domainHealthCheck.findUnique.mockResolvedValueOnce({ spfStatus: 'PASS', dkimStatus: 'FAIL' });
    const r = await getDomainAuthHold('ws', 'sender@rankologic.com');
    expect(r.held).toBe(true);
    expect(r.reason).toMatch(/DKIM/);
  });

  it('holds when SPF is INVALID', async () => {
    prisma.domainHealthCheck.findUnique.mockResolvedValueOnce({ spfStatus: 'INVALID', dkimStatus: 'PASS' });
    expect((await getDomainAuthHold('ws', 'a@x.com')).held).toBe(true);
  });

  it('does not hold when SPF+DKIM pass', async () => {
    prisma.domainHealthCheck.findUnique.mockResolvedValueOnce({ spfStatus: 'PASS', dkimStatus: 'PASS' });
    expect((await getDomainAuthHold('ws', 'a@websiterankerrs.tech')).held).toBe(false);
  });

  it('does not hold on UNKNOWN or when the domain was never checked', async () => {
    prisma.domainHealthCheck.findUnique.mockResolvedValueOnce({ spfStatus: 'UNKNOWN', dkimStatus: 'UNKNOWN' });
    expect((await getDomainAuthHold('ws', 'a@x.com')).held).toBe(false);
    prisma.domainHealthCheck.findUnique.mockResolvedValueOnce(null);
    expect((await getDomainAuthHold('ws', 'a@x.com')).held).toBe(false);
  });

  it('does not hold when the address has no domain', async () => {
    expect((await getDomainAuthHold('ws', 'not-an-email')).held).toBe(false);
  });
});

describe('getReputationHold', () => {
  it('holds when the mailbox is AT_RISK or CRITICAL', async () => {
    prisma.mailboxHealth.findUnique.mockResolvedValueOnce({ protectionLevel: 'CRITICAL', protectionReason: 'bounce spike' });
    const r = await getReputationHold('mb');
    expect(r.held).toBe(true);
    expect(r.reason).toBe('bounce spike');
  });

  it('does not hold at NORMAL/WARNING or when no health row exists', async () => {
    prisma.mailboxHealth.findUnique.mockResolvedValueOnce({ protectionLevel: 'WARNING', protectionReason: null });
    expect((await getReputationHold('mb')).held).toBe(false);
    prisma.mailboxHealth.findUnique.mockResolvedValueOnce(null);
    expect((await getReputationHold('mb')).held).toBe(false);
  });
});

describe('getRecipientPoolHold', () => {
  it('holds when active warmups already target more than the pool can absorb', async () => {
    // 3 recipients x 2/day = 6; two mailboxes at 35 + 30 = 65.
    prisma.warmupRecipient.count.mockResolvedValueOnce(3);
    prisma.emailWarmupConfig.aggregate.mockResolvedValueOnce({ _sum: { currentDailyLimit: 65 } });
    const r = await getRecipientPoolHold('ws', 2);
    expect(r.held).toBe(true);
    expect(r.reason).toMatch(/absorb 6 message/);
    expect(r.reason).toMatch(/target 65/);
  });

  it('holds when there are no consented recipients at all', async () => {
    prisma.warmupRecipient.count.mockResolvedValueOnce(0);
    prisma.emailWarmupConfig.aggregate.mockResolvedValueOnce({ _sum: { currentDailyLimit: 5 } });
    expect((await getRecipientPoolHold('ws', 2)).held).toBe(true);
  });

  it('does not hold while demand is below pool capacity', async () => {
    prisma.warmupRecipient.count.mockResolvedValueOnce(20);
    prisma.emailWarmupConfig.aggregate.mockResolvedValueOnce({ _sum: { currentDailyLimit: 10 } });
    expect((await getRecipientPoolHold('ws', 2)).held).toBe(false);
  });
});

describe('getPlacementHold', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  const test = (folders: string[], createdAt = '2026-11-23T10:00:00Z') => ({
    createdAt: new Date(createdAt),
    results: folders.map((observedFolder) => ({ observedFolder })),
  });

  it('holds when half or more of the reported seeds landed in spam', async () => {
    prisma.inboxPlacementTest.findMany.mockResolvedValueOnce([test(['SPAM', 'SPAM', 'PRIMARY', 'UNREPORTED'])]);
    const r = await getPlacementHold('mb', now);
    expect(r.held).toBe(true);
    expect(r.reason).toMatch(/2 of 3 reported/);
  });

  it('counts NOT_RECEIVED as not reaching the inbox', async () => {
    prisma.inboxPlacementTest.findMany.mockResolvedValueOnce([test(['NOT_RECEIVED', 'PRIMARY'])]);
    expect((await getPlacementHold('mb', now)).held).toBe(true);
  });

  it('does not hold when most reported seeds reached an inbox folder', async () => {
    prisma.inboxPlacementTest.findMany.mockResolvedValueOnce([test(['PRIMARY', 'PROMOTIONS', 'SPAM'])]);
    expect((await getPlacementHold('mb', now)).held).toBe(false);
  });

  it('skips tests nobody has reported on and uses the latest reported one', async () => {
    prisma.inboxPlacementTest.findMany.mockResolvedValueOnce([
      test(['UNREPORTED', 'UNREPORTED'], '2026-11-24T09:00:00Z'),
      test(['SPAM', 'SPAM'], '2026-11-22T09:00:00Z'),
    ]);
    expect((await getPlacementHold('mb', now)).held).toBe(true);
  });

  it('does not hold without any placement evidence', async () => {
    prisma.inboxPlacementTest.findMany.mockResolvedValueOnce([]);
    expect((await getPlacementHold('mb', now)).held).toBe(false);
  });
});

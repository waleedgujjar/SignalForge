import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, gate } = vi.hoisted(() => ({
  prisma: {
    emailWarmupConfig: { findMany: vi.fn(), update: vi.fn() },
  },
  gate: {
    getDomainAuthHold: vi.fn(),
    getReputationHold: vi.fn(),
    getRecipientPoolHold: vi.fn(),
    getPlacementHold: vi.fn(),
  },
}));
vi.mock('@signalforge/database', () => ({ prisma }));
vi.mock('./warmup-gate.js', () => gate);
vi.mock('./config-service.js', () => ({ warmupConfigService: { markCompleted: vi.fn() } }));

import { WarmupSchedulerService } from './scheduler.js';

const NOT_HELD = { held: false };
const now = new Date('2026-11-24T12:00:00Z');

function config(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cfg_1',
    workspaceId: 'ws_1',
    mailboxId: 'mb_1',
    enabled: true,
    status: 'ACTIVE',
    startingDailyLimit: 5,
    maximumDailyLimit: 50,
    rampStep: 5,
    rampIntervalHours: 24,
    currentDailyLimit: 35,
    startDate: new Date('2026-11-01T00:00:00Z'),
    lastProgressionAt: new Date('2026-11-20T00:00:00Z'),
    mailbox: { emailAddress: 'waleed@rankologic.com', healthStatus: 'HEALTHY' },
    ...overrides,
  };
}

function scheduler() {
  return new WarmupSchedulerService({ add: vi.fn() } as never, { select: vi.fn() }, 2);
}

beforeEach(() => {
  vi.clearAllMocks();
  gate.getDomainAuthHold.mockResolvedValue(NOT_HELD);
  gate.getReputationHold.mockResolvedValue(NOT_HELD);
  gate.getRecipientPoolHold.mockResolvedValue(NOT_HELD);
  gate.getPlacementHold.mockResolvedValue(NOT_HELD);
});

describe('WarmupSchedulerService.advanceDailyLimits', () => {
  it('ramps when nothing holds it', async () => {
    prisma.emailWarmupConfig.findMany.mockResolvedValueOnce([config()]);
    const result = await scheduler().advanceDailyLimits(now);
    expect(result.progressed).toBe(1);
    expect(prisma.emailWarmupConfig.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ currentDailyLimit: 40 }) }),
    );
  });

  it('does not ramp when the recipient pool is saturated', async () => {
    gate.getRecipientPoolHold.mockResolvedValueOnce({ held: true, reason: 'pool full' });
    prisma.emailWarmupConfig.findMany.mockResolvedValueOnce([config()]);
    const result = await scheduler().advanceDailyLimits(now);
    expect(result.progressed).toBe(0);
    expect(prisma.emailWarmupConfig.update).not.toHaveBeenCalled();
    expect(gate.getRecipientPoolHold).toHaveBeenCalledWith('ws_1', 2);
  });

  it('does not ramp when the latest placement test shows spam', async () => {
    gate.getPlacementHold.mockResolvedValueOnce({ held: true, reason: '3 of 3 in spam' });
    prisma.emailWarmupConfig.findMany.mockResolvedValueOnce([config()]);
    const result = await scheduler().advanceDailyLimits(now);
    expect(result.progressed).toBe(0);
    expect(prisma.emailWarmupConfig.update).not.toHaveBeenCalled();
  });
});

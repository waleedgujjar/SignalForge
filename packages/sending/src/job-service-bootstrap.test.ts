import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    campaign: { findFirst: vi.fn() },
    sendingJob: { findFirst: vi.fn(), findUnique: vi.fn() },
  },
}));
vi.mock('@signalforge/database', () => ({ prisma, Prisma: {} }));
vi.mock('@signalforge/queue', () => ({ publishWorkflowEvent: vi.fn() }));
vi.mock('@signalforge/deliverability', () => ({ buildIdempotencyKey: (parts: unknown[]) => parts.join('|') }));
vi.mock('@signalforge/campaigns', () => ({ countFollowUpSteps: () => 0, delayToDays: () => 0 }));

import { SendingJobService } from './job-service.js';

// Always-open window, 2–5 minutes between emails (the campaign's settings).
const scheduleConfig = {
  timezone: 'UTC',
  days: [0, 1, 2, 3, 4, 5, 6],
  startTime: '00:00',
  endTime: '23:59',
  minDelayMinutes: 2,
  maxDelayMinutes: 5,
};

function campaignWithLeads(count: number) {
  return {
    id: 'camp_1',
    scheduleConfig,
    steps: [{ id: 'step_1', subjectTemplate: 'S', bodyTemplate: 'B' }],
    campaignLeads: Array.from({ length: count }, (_, i) => ({
      id: `cl_${i}`,
      leadId: `lead_${i}`,
      subjectOverride: null,
      bodyOverride: null,
    })),
  };
}

let created: Date[];
let service: SendingJobService;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
  created = [];
  service = new SendingJobService();
  service.createJob = vi.fn(async (input: { scheduledAt: Date }) => {
    created.push(input.scheduledAt);
    return {} as never;
  }) as never;
  prisma.sendingJob.findUnique.mockResolvedValue(null);
  prisma.sendingJob.findFirst.mockResolvedValue(null);
});

describe('SendingJobService.bootstrapCampaign — spacing', () => {
  it('spaces each first email 2–5 minutes after the previous one instead of bursting', async () => {
    prisma.campaign.findFirst.mockResolvedValueOnce(campaignWithLeads(10));
    await service.bootstrapCampaign('camp_1', 'ws_1');
    expect(created).toHaveLength(10);
    for (let i = 1; i < created.length; i += 1) {
      const gapMinutes = (created[i]!.getTime() - created[i - 1]!.getTime()) / 60_000;
      expect(gapMinutes).toBeGreaterThanOrEqual(2);
      expect(gapMinutes).toBeLessThanOrEqual(5);
    }
    // 10 emails take at least 20 minutes, not a single 2–5 minute burst.
    const spanMinutes = (created[9]!.getTime() - new Date('2026-11-24T10:00:00Z').getTime()) / 60_000;
    expect(spanMinutes).toBeGreaterThanOrEqual(20);
  });

  it('continues after first emails that are already queued', async () => {
    const lastQueued = new Date('2026-11-24T11:00:00Z');
    prisma.sendingJob.findFirst.mockResolvedValueOnce({ scheduledAt: lastQueued });
    prisma.campaign.findFirst.mockResolvedValueOnce(campaignWithLeads(1));
    await service.bootstrapCampaign('camp_1', 'ws_1');
    expect(created[0]!.getTime()).toBeGreaterThanOrEqual(lastQueued.getTime() + 2 * 60_000);
  });
});

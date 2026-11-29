import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@signalforge/database', () => ({ prisma: {} }));

import { DeliverabilityAlertService } from './alert-service.js';

type Spyable = {
  raise: (...args: unknown[]) => Promise<{ created: boolean }>;
  resolveOpenForEntity: (...args: unknown[]) => Promise<void>;
};

const passing = { domain: 'rankologic.com', spfStatus: 'PASS', dkimStatus: 'PASS', dmarcStatus: 'PASS', mxStatus: 'PASS' } as const;

let service: DeliverabilityAlertService;
let raise: ReturnType<typeof vi.fn>;
let resolve: ReturnType<typeof vi.fn>;

beforeEach(() => {
  service = new DeliverabilityAlertService();
  raise = vi.fn().mockResolvedValue({ created: true });
  resolve = vi.fn().mockResolvedValue(undefined);
  (service as unknown as Spyable).raise = raise;
  (service as unknown as Spyable).resolveOpenForEntity = resolve;
});

describe('evaluateDomain — blocklists', () => {
  it('raises a CRITICAL DOMAIN_BLOCKLISTED alert when a list reports the domain', async () => {
    const raised = await service.evaluateDomain({
      workspaceId: 'ws',
      domain: { ...passing, rawResults: { blocklists: [{ list: 'dbl.spamhaus.org', status: 'LISTED', code: '127.0.1.2' }] } },
    });
    expect(raised).toBe(1);
    expect(raise).toHaveBeenCalledWith(
      expect.objectContaining({ alertType: 'DOMAIN_BLOCKLISTED', severity: 'CRITICAL', entityId: 'rankologic.com' }),
    );
  });

  it('resolves an open blocklist alert when the latest check is clean', async () => {
    await service.evaluateDomain({
      workspaceId: 'ws',
      domain: { ...passing, rawResults: { blocklists: [{ list: 'dbl.spamhaus.org', status: 'CLEAN', code: null }] } },
    });
    expect(raise).not.toHaveBeenCalled();
    expect(resolve).toHaveBeenCalledWith('ws', 'DOMAIN', 'rankologic.com', ['DOMAIN_BLOCKLISTED']);
  });

  it('never raises on UNKNOWN (refused) lookups', async () => {
    await service.evaluateDomain({
      workspaceId: 'ws',
      domain: { ...passing, rawResults: { blocklists: [{ list: 'dbl.spamhaus.org', status: 'UNKNOWN', code: '127.255.255.254' }] } },
    });
    expect(raise).not.toHaveBeenCalled();
  });

  it('leaves blocklist alerts alone for rows without blocklist data', async () => {
    await service.evaluateDomain({ workspaceId: 'ws', domain: { ...passing, rawResults: { checkedAt: 'x' } } });
    expect(resolve).not.toHaveBeenCalledWith('ws', 'DOMAIN', 'rankologic.com', ['DOMAIN_BLOCKLISTED']);
  });
});

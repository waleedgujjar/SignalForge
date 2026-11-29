import { describe, expect, it } from 'vitest';
import {
  linkAlignmentChecks,
  openTrackingCheck,
  placementEvidenceCheck,
  recentContactCheck,
} from './deliverability-checks.js';

describe('linkAlignmentChecks', () => {
  const apiUrl = 'https://api.websiterankerrs.tech';

  it('warns when links live on another domain than the sender (current production setup)', () => {
    const [check] = linkAlignmentChecks(['rankologic.com'], { apiUrl });
    expect(check?.passed).toBe(false);
    expect(check?.message).toMatch(/api\.websiterankerrs\.tech, not rankologic\.com/);
    expect(check?.message).toMatch(/rankologic\.com=https:\/\/link\.rankologic\.com/);
  });

  it('passes when the API host is on the sending domain', () => {
    expect(linkAlignmentChecks(['websiterankerrs.tech'], { apiUrl })[0]?.passed).toBe(true);
  });

  it('passes once a branded host is configured for the domain', () => {
    const checks = linkAlignmentChecks(['rankologic.com'], {
      apiUrl,
      trackingHosts: 'rankologic.com=https://link.rankologic.com',
    });
    expect(checks[0]?.passed).toBe(true);
  });

  it('blocks launch when links would use the internal Docker address', () => {
    const [check] = linkAlignmentChecks(['rankologic.com'], { apiUrl: 'http://api:4000' });
    expect(check).toMatchObject({ passed: false, severity: 'error' });
    expect(check?.message).toMatch(/http:\/\/api:4000, which recipients cannot open/);
  });

  it('prefers PUBLIC_API_URL over the internal API_URL', () => {
    const checks = linkAlignmentChecks(['websiterankerrs.tech'], {
      apiUrl: 'http://api:4000',
      publicApiUrl: 'https://api.websiterankerrs.tech',
    });
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ id: 'link_alignment_websiterankerrs.tech', passed: true });
  });

  it('skips the check when the API URL is unknown', () => {
    expect(linkAlignmentChecks(['rankologic.com'], { apiUrl: undefined })).toEqual([]);
  });
});

describe('openTrackingCheck', () => {
  it('warns while open tracking is on', () => {
    expect(openTrackingCheck(true)).toMatchObject({ passed: false, severity: 'warning' });
    expect(openTrackingCheck(false).passed).toBe(true);
  });
});

describe('recentContactCheck', () => {
  it('warns about leads emailed by another campaign in the window', () => {
    const check = recentContactCheck(9, 10, 7);
    expect(check.passed).toBe(false);
    expect(check.message).toMatch(/9 of 10 lead\(s\)/);
    expect(recentContactCheck(0, 10, 7).passed).toBe(true);
  });
});

describe('placementEvidenceCheck', () => {
  const t = (createdAt: string, folders: string[]) => ({
    createdAt: new Date(createdAt),
    results: folders.map((observedFolder) => ({ observedFolder })),
  });

  it('treats missing evidence as a warning, never a pass', () => {
    expect(placementEvidenceCheck([], 14).passed).toBe(false);
    expect(placementEvidenceCheck([t('2026-11-23', ['UNREPORTED'])], 14).message).toMatch(/No inbox placement test/);
  });

  it('reports spam placement from the latest reported test', () => {
    const check = placementEvidenceCheck(
      [t('2026-11-20', ['PRIMARY']), t('2026-11-23', ['SPAM', 'SPAM', 'PRIMARY', 'UNREPORTED'])],
      14,
    );
    expect(check.passed).toBe(false);
    expect(check.message).toMatch(/2026-11-23\): 2 of 3 reported/);
  });

  it('passes when every reported seed reached an inbox folder', () => {
    expect(placementEvidenceCheck([t('2026-11-23', ['PRIMARY', 'PROMOTIONS', 'UNREPORTED'])], 14).passed).toBe(true);
  });
});

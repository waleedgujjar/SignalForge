import { describe, expect, it } from 'vitest';
import { checkDomainBlocklists, interpretBlocklistAnswer, parseDmarcReporting } from './reputation-checker.js';
import { buildDomainRecommendations } from './recommendation-service.js';

describe('parseDmarcReporting', () => {
  it('reports no destinations for a bare p=none record (the live state of both domains)', () => {
    expect(parseDmarcReporting('v=DMARC1; p=none')).toEqual({ record: 'v=DMARC1; p=none', rua: [], ruf: [], pct: null });
  });

  it('parses rua, ruf and pct', () => {
    const r = parseDmarcReporting('v=DMARC1; p=quarantine; pct=50; rua=mailto:a@x.com, mailto:b@y.com; ruf=mailto:f@x.com');
    expect(r.rua).toEqual(['mailto:a@x.com', 'mailto:b@y.com']);
    expect(r.ruf).toEqual(['mailto:f@x.com']);
    expect(r.pct).toBe(50);
  });

  it('handles a missing record', () => {
    expect(parseDmarcReporting(null).rua).toEqual([]);
  });
});

describe('interpretBlocklistAnswer', () => {
  it('treats an empty answer as clean', () => {
    expect(interpretBlocklistAnswer('dbl.spamhaus.org', []).status).toBe('CLEAN');
  });

  it('treats a 127.0.1.x Spamhaus DBL answer as listed', () => {
    expect(interpretBlocklistAnswer('dbl.spamhaus.org', ['127.0.1.2'])).toMatchObject({ status: 'LISTED', code: '127.0.1.2' });
  });

  it('treats Spamhaus refusal codes as unknown, never as listed', () => {
    for (const code of ['127.255.255.252', '127.255.255.254', '127.255.255.255']) {
      expect(interpretBlocklistAnswer('dbl.spamhaus.org', [code]).status).toBe('UNKNOWN');
    }
  });

  it('treats a URIBL/SURBL 127.0.0.1 (blocked resolver) as unknown', () => {
    expect(interpretBlocklistAnswer('multi.uribl.com', ['127.0.0.1']).status).toBe('UNKNOWN');
    expect(interpretBlocklistAnswer('multi.surbl.org', ['127.0.0.1']).status).toBe('UNKNOWN');
    expect(interpretBlocklistAnswer('multi.surbl.org', ['127.0.0.8']).status).toBe('LISTED');
  });
});

describe('checkDomainBlocklists', () => {
  it('maps NXDOMAIN to clean and transport errors to unknown', async () => {
    const resolve4 = async (host: string) => {
      if (host.endsWith('dbl.spamhaus.org')) throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' });
      if (host.endsWith('uribl.com')) throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' });
      return ['127.0.0.8'];
    };
    const results = await checkDomainBlocklists('example.com', { resolve4 });
    const byList = Object.fromEntries(results.map((r) => [r.list, r.status]));
    expect(byList).toEqual({ 'dbl.spamhaus.org': 'CLEAN', 'multi.uribl.com': 'UNKNOWN', 'multi.surbl.org': 'LISTED' });
  });
});

describe('buildDomainRecommendations — reputation', () => {
  const pass = { domain: 'rankologic.com', spfStatus: 'PASS', dkimStatus: 'PASS', dmarcStatus: 'PASS', mxStatus: 'PASS' } as const;

  it('recommends a DMARC rua address when none is published', () => {
    const recs = buildDomainRecommendations({ ...pass, rawResults: { dmarc: { record: 'v=DMARC1; p=none', rua: [] } } });
    expect(recs.join(' ')).toMatch(/no rua= reporting address/);
  });

  it('puts a blocklist listing first', () => {
    const recs = buildDomainRecommendations({
      ...pass,
      rawResults: { dmarc: { rua: ['mailto:a@x.com'] }, blocklists: [{ list: 'dbl.spamhaus.org', status: 'LISTED' }] },
    });
    expect(recs[0]).toMatch(/listed on dbl\.spamhaus\.org/);
    expect(recs.join(' ')).not.toMatch(/rua=/);
  });

  it('adds nothing for rows checked before reputation data existed', () => {
    expect(buildDomainRecommendations({ ...pass, rawResults: { checkedAt: '2026-11-01' } })).toEqual([]);
  });
});

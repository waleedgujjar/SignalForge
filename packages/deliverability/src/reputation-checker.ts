/// Domain reputation signals that can be checked from DNS alone: DMARC aggregate
/// reporting (is anyone receiving authentication reports?) and listing on the
/// main domain blocklists. A clean blocklist result is NOT proof of good
/// reputation — Gmail and Microsoft keep their own, private reputation — it only
/// rules out the public listings.

import { Resolver } from 'node:dns/promises';

export interface DmarcReporting {
  record: string | null;
  /// Aggregate report destinations (rua=). Empty → no DMARC reports at all.
  rua: string[];
  /// Forensic report destinations (ruf=).
  ruf: string[];
  pct: number | null;
}

export function parseDmarcReporting(record: string | null | undefined): DmarcReporting {
  if (!record) return { record: null, rua: [], ruf: [], pct: null };
  const tag = (name: string): string | null => {
    const match = new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*([^;]*)`, 'i').exec(record);
    return match?.[1]?.trim() ?? null;
  };
  const uris = (value: string | null) =>
    value ? value.split(',').map((v) => v.trim()).filter(Boolean) : [];
  const pctRaw = tag('pct');
  const pct = pctRaw != null && /^\d+$/.test(pctRaw) ? Number(pctRaw) : null;
  return { record, rua: uris(tag('rua')), ruf: uris(tag('ruf')), pct };
}

export type BlocklistStatus = 'LISTED' | 'CLEAN' | 'UNKNOWN';

export interface BlocklistResult {
  list: string;
  status: BlocklistStatus;
  /// The A record returned, when any (the listing/return code).
  code: string | null;
  detail?: string;
}

export const DOMAIN_BLOCKLISTS = ['dbl.spamhaus.org', 'multi.surbl.org', 'multi.uribl.com'] as const;

/**
 * Return codes that mean "your query was refused / not answered", not "listed":
 * Spamhaus answers 127.255.255.252/254/255 for typos, queries via public open
 * resolvers, and over-quota; URIBL and SURBL answer 127.0.0.1 when the resolver
 * is blocked from querying them.
 */
export function interpretBlocklistAnswer(list: string, addresses: string[]): BlocklistResult {
  const code = addresses[0] ?? null;
  if (!code) return { list, status: 'CLEAN', code: null };
  if (code.startsWith('127.255.255.')) {
    return { list, status: 'UNKNOWN', code, detail: 'Query refused by the list (public/open resolver or quota).' };
  }
  if ((list.endsWith('uribl.com') || list.endsWith('surbl.org')) && code === '127.0.0.1') {
    return { list, status: 'UNKNOWN', code, detail: 'Resolver blocked by the list operator.' };
  }
  if (code.startsWith('127.')) return { list, status: 'LISTED', code };
  return { list, status: 'UNKNOWN', code, detail: 'Unexpected answer.' };
}

export type A4Resolver = (hostname: string) => Promise<string[]>;

function isNxdomain(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? '';
  return /ENOTFOUND|ENODATA|NXDOMAIN/i.test(code);
}

export async function checkDomainBlocklists(
  domain: string,
  opts: { resolve4?: A4Resolver; timeoutMs?: number } = {},
): Promise<BlocklistResult[]> {
  const timeoutMs = opts.timeoutMs ?? 5000;
  const resolve4: A4Resolver =
    opts.resolve4 ??
    ((host) => {
      // System resolver on purpose: list operators refuse public resolvers
      // such as 8.8.8.8, which would make every answer UNKNOWN.
      const resolver = new Resolver({ timeout: timeoutMs, tries: 1 });
      return resolver.resolve4(host);
    });
  return Promise.all(
    DOMAIN_BLOCKLISTS.map(async (list) => {
      try {
        return interpretBlocklistAnswer(list, await resolve4(`${domain}.${list}`));
      } catch (error) {
        if (isNxdomain(error)) return { list, status: 'CLEAN' as const, code: null };
        return {
          list,
          status: 'UNKNOWN' as const,
          code: null,
          detail: error instanceof Error ? error.message.slice(0, 200) : 'lookup failed',
        };
      }
    }),
  );
}

/// Inbox placement testing with seed inboxes the workspace owns.
///
/// An SMTP 250 only means the receiving server accepted the message; it says
/// nothing about Primary vs Promotions vs Spam. This service sends one
/// controlled message per seed inbox and stores the folder the seed owner
/// reports after checking the inbox. It never infers or estimates a folder.

import { promises as dns } from 'node:dns';
import { prisma } from '@signalforge/database';

export const MAX_PLACEMENT_SEEDS = 10;

export const PLACEMENT_FOLDERS = [
  'UNREPORTED',
  'PRIMARY',
  'INBOX',
  'PROMOTIONS',
  'UPDATES',
  'SPAM',
  'NOT_RECEIVED',
  'OTHER',
] as const;
export type PlacementFolderValue = (typeof PLACEMENT_FOLDERS)[number];

/// Folders that count as reaching the inbox (Gmail tabs are all "inbox").
const INBOX_FOLDERS = new Set<PlacementFolderValue>(['PRIMARY', 'INBOX', 'PROMOTIONS', 'UPDATES']);
const SPAM_FOLDERS = new Set<PlacementFolderValue>(['SPAM', 'NOT_RECEIVED']);

export type SeedProvider =
  | 'GMAIL'
  | 'GOOGLE_WORKSPACE'
  | 'OUTLOOK'
  | 'MICROSOFT_365'
  | 'YAHOO'
  | 'ICLOUD'
  | 'OTHER';

const CONSUMER_DOMAINS: Record<string, SeedProvider> = {
  'gmail.com': 'GMAIL',
  'googlemail.com': 'GMAIL',
  'outlook.com': 'OUTLOOK',
  'hotmail.com': 'OUTLOOK',
  'live.com': 'OUTLOOK',
  'msn.com': 'OUTLOOK',
  'yahoo.com': 'YAHOO',
  'ymail.com': 'YAHOO',
  'icloud.com': 'ICLOUD',
  'me.com': 'ICLOUD',
  'mac.com': 'ICLOUD',
};

export type MxResolver = (domain: string) => Promise<Array<{ exchange: string }>>;

/**
 * The mailbox provider that will filter mail for a seed address: consumer
 * domains by name, custom domains by their MX host (Google Workspace and
 * Microsoft 365 apply their own filtering, separate from consumer Gmail/Outlook).
 */
export async function classifySeedProvider(
  email: string,
  resolveMx: MxResolver = (d) => dns.resolveMx(d),
): Promise<SeedProvider> {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  const known = CONSUMER_DOMAINS[domain];
  if (known) return known;
  try {
    const mx = (await resolveMx(domain)).map((r) => r.exchange.toLowerCase());
    if (mx.some((h) => h.endsWith('google.com') || h.endsWith('googlemail.com'))) return 'GOOGLE_WORKSPACE';
    if (mx.some((h) => h.endsWith('protection.outlook.com') || h.endsWith('outlook.com'))) return 'MICROSOFT_365';
    if (mx.some((h) => h.includes('yahoodns.net'))) return 'YAHOO';
  } catch {
    // Unresolvable MX: the send will likely fail too; classify as OTHER.
  }
  return 'OTHER';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeSeedList(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of raw) {
    const email = value.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    if (!EMAIL_RE.test(email)) throw new Error(`Invalid seed email: ${value}`);
    seen.add(email);
    out.push(email);
  }
  if (out.length === 0) throw new Error('Add at least one seed inbox you own.');
  if (out.length > MAX_PLACEMENT_SEEDS) {
    throw new Error(`At most ${MAX_PLACEMENT_SEEDS} seed inboxes per test.`);
  }
  return out;
}

export interface PlacementSendResult {
  messageId?: string | null;
}

/// Sends the test message to one seed. Supplied by the caller, which owns the
/// mailbox credentials and builds the message exactly like a campaign send.
export type PlacementSender = (input: { resultId: string; to: string }) => Promise<PlacementSendResult>;

export interface CreatePlacementTestInput {
  workspaceId: string;
  mailboxId: string;
  campaignId?: string | null;
  fromEmail: string;
  subject: string;
  body: string;
  trackOpens: boolean;
  seedEmails: string[];
}

export interface PlacementSummaryCounts {
  total: number;
  sent: number;
  failed: number;
  reported: number;
  inbox: number;
  spam: number;
  other: number;
}

export function summarizeResults(
  results: Array<{ sendStatus: string; observedFolder: string }>,
): PlacementSummaryCounts {
  const counts: PlacementSummaryCounts = { total: results.length, sent: 0, failed: 0, reported: 0, inbox: 0, spam: 0, other: 0 };
  for (const r of results) {
    if (r.sendStatus === 'SENT') counts.sent += 1;
    if (r.sendStatus === 'FAILED') counts.failed += 1;
    const folder = r.observedFolder as PlacementFolderValue;
    if (folder === 'UNREPORTED') continue;
    counts.reported += 1;
    if (INBOX_FOLDERS.has(folder)) counts.inbox += 1;
    else if (SPAM_FOLDERS.has(folder)) counts.spam += 1;
    else counts.other += 1;
  }
  return counts;
}

export class PlacementTestService {
  constructor(private readonly resolveMx: MxResolver = (d) => dns.resolveMx(d)) {}

  /**
   * Creates the test, then sends to each seed one at a time, recording the
   * SMTP outcome per seed. A failed seed does not stop the others.
   */
  async createAndSend(input: CreatePlacementTestInput, send: PlacementSender) {
    const seeds = normalizeSeedList(input.seedEmails);
    if (!input.subject.trim() || !input.body.trim()) throw new Error('Subject and body are required.');
    if (seeds.includes(input.fromEmail.toLowerCase())) {
      throw new Error('A seed cannot be the sending mailbox itself.');
    }
    const providers = await Promise.all(seeds.map((s) => classifySeedProvider(s, this.resolveMx)));

    const test = await prisma.inboxPlacementTest.create({
      data: {
        workspaceId: input.workspaceId,
        mailboxId: input.mailboxId,
        campaignId: input.campaignId ?? null,
        fromEmail: input.fromEmail,
        subject: input.subject,
        body: input.body,
        trackOpens: input.trackOpens,
        results: {
          create: seeds.map((seedEmail, i) => ({ seedEmail, provider: providers[i] ?? 'OTHER' })),
        },
      },
      include: { results: { orderBy: { seedEmail: 'asc' } } },
    });

    for (const result of test.results) {
      try {
        const sent = await send({ resultId: result.id, to: result.seedEmail });
        await prisma.inboxPlacementResult.update({
          where: { id: result.id },
          data: { sendStatus: 'SENT', sentAt: new Date(), messageId: sent.messageId ?? null },
        });
      } catch (error) {
        await prisma.inboxPlacementResult.update({
          where: { id: result.id },
          data: {
            sendStatus: 'FAILED',
            sendError: (error instanceof Error ? error.message : String(error)).slice(0, 500),
          },
        });
      }
    }
    return this.get(input.workspaceId, test.id);
  }

  async get(workspaceId: string, testId: string) {
    const test = await prisma.inboxPlacementTest.findFirst({
      where: { id: testId, workspaceId },
      include: {
        results: { orderBy: { seedEmail: 'asc' } },
        mailbox: { select: { emailAddress: true } },
        campaign: { select: { id: true, name: true } },
      },
    });
    if (!test) throw new Error('Placement test not found');
    return { ...test, summary: summarizeResults(test.results) };
  }

  async list(workspaceId: string, opts: { mailboxId?: string; limit?: number } = {}) {
    const tests = await prisma.inboxPlacementTest.findMany({
      where: { workspaceId, ...(opts.mailboxId ? { mailboxId: opts.mailboxId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(opts.limit ?? 20, 1), 100),
      include: {
        results: { orderBy: { seedEmail: 'asc' } },
        mailbox: { select: { emailAddress: true } },
        campaign: { select: { id: true, name: true } },
      },
    });
    return tests.map((t) => ({ ...t, summary: summarizeResults(t.results) }));
  }

  /// The seed owner records the folder they actually saw.
  async report(
    workspaceId: string,
    testId: string,
    resultId: string,
    folder: PlacementFolderValue,
    note?: string | null,
  ) {
    if (!PLACEMENT_FOLDERS.includes(folder)) throw new Error(`Invalid folder: ${folder}`);
    const result = await prisma.inboxPlacementResult.findFirst({
      where: { id: resultId, testId, test: { workspaceId } },
      select: { id: true },
    });
    if (!result) throw new Error('Placement result not found');
    return prisma.inboxPlacementResult.update({
      where: { id: resultId },
      data: {
        observedFolder: folder,
        reportedAt: folder === 'UNREPORTED' ? null : new Date(),
        note: note?.trim() ? note.trim().slice(0, 500) : null,
      },
    });
  }

  /**
   * Per sending mailbox, aggregated over its tests in the window: how many
   * reported seeds reached an inbox folder vs spam, split by seed provider —
   * so domains and SMTP accounts can be compared on observed data only.
   */
  async compare(workspaceId: string, sinceDays = 30) {
    const since = new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000);
    const tests = await prisma.inboxPlacementTest.findMany({
      where: { workspaceId, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      include: { results: { select: { provider: true, sendStatus: true, observedFolder: true } } },
    });
    const byMailbox = new Map<
      string,
      { mailboxId: string; fromEmail: string; tests: number; lastTestAt: Date; overall: PlacementSummaryCounts; byProvider: Record<string, PlacementSummaryCounts> }
    >();
    for (const test of tests) {
      const entry = byMailbox.get(test.mailboxId) ?? {
        mailboxId: test.mailboxId,
        fromEmail: test.fromEmail,
        tests: 0,
        lastTestAt: test.createdAt,
        overall: summarizeResults([]),
        byProvider: {},
      };
      entry.tests += 1;
      const all = summarizeResults(test.results);
      for (const key of Object.keys(all) as Array<keyof PlacementSummaryCounts>) entry.overall[key] += all[key];
      const providers = new Set(test.results.map((r) => r.provider));
      for (const provider of providers) {
        const part = summarizeResults(test.results.filter((r) => r.provider === provider));
        const acc = entry.byProvider[provider] ?? summarizeResults([]);
        for (const key of Object.keys(part) as Array<keyof PlacementSummaryCounts>) acc[key] += part[key];
        entry.byProvider[provider] = acc;
      }
      byMailbox.set(test.mailboxId, entry);
    }
    return [...byMailbox.values()];
  }
}

export const placementTestService = new PlacementTestService();

/// Deliverability gates for warmup: a mailbox should not warm a domain whose
/// authentication is broken, and should not keep ramping while the mailbox is
/// in a reputation-protection state. Both read existing deliverability data
/// (DomainHealthCheck, MailboxHealth) directly — no new tracking.

import { prisma } from '@signalforge/database';

export interface WarmupHold {
  held: boolean;
  reason?: string;
}

const NOT_HELD: WarmupHold = { held: false };

function domainOf(email: string | null | undefined): string | null {
  const at = (email ?? '').lastIndexOf('@');
  if (at === -1) return null;
  return email!.slice(at + 1).trim().toLowerCase() || null;
}

/**
 * Blocks warmup when the sending domain's SPF or DKIM is a definite FAIL/INVALID.
 * UNKNOWN / NOT_CHECKED / no row never blocks — an inconclusive check must not
 * stop a correctly-configured domain (the scheduler auto-checks sending domains).
 */
export async function getDomainAuthHold(workspaceId: string, emailAddress: string): Promise<WarmupHold> {
  const domain = domainOf(emailAddress);
  if (!domain) return NOT_HELD;
  const row = await prisma.domainHealthCheck.findUnique({
    where: { workspaceId_domain: { workspaceId, domain } },
    select: { spfStatus: true, dkimStatus: true },
  });
  if (!row) return NOT_HELD;
  const bad = (s: string) => s === 'FAIL' || s === 'INVALID';
  if (bad(row.dkimStatus)) return { held: true, reason: `DKIM is ${row.dkimStatus} for ${domain} — enable DKIM before warming.` };
  if (bad(row.spfStatus)) return { held: true, reason: `SPF is ${row.spfStatus} for ${domain}.` };
  return NOT_HELD;
}

/**
 * Holds the ramp when the mailbox is in a reputation-protection state
 * (AT_RISK / CRITICAL), which the deliverability engine sets from bounce and
 * complaint rates. This keeps warmup from increasing volume on a mailbox that
 * is already showing deliverability trouble.
 */
export async function getReputationHold(mailboxId: string): Promise<WarmupHold> {
  const health = await prisma.mailboxHealth.findUnique({
    where: { mailboxId },
    select: { protectionLevel: true, protectionReason: true },
  });
  if (health && (health.protectionLevel === 'AT_RISK' || health.protectionLevel === 'CRITICAL')) {
    return { held: true, reason: health.protectionReason ?? `Mailbox protection level is ${health.protectionLevel}.` };
  }
  return NOT_HELD;
}

/**
 * Holds the ramp when the consented recipient pool cannot absorb more volume.
 * Total warmup demand (the current daily limits of every active warmup in the
 * workspace) is compared with recipients × per-recipient daily cap; ramping past
 * that only creates slots that will be skipped. The fix is more consented
 * recipients, not more volume.
 */
export async function getRecipientPoolHold(workspaceId: string, maxPerRecipientPerDay: number): Promise<WarmupHold> {
  const [recipients, demand] = await Promise.all([
    prisma.warmupRecipient.count({ where: { workspaceId, enabled: true, consentConfirmed: true } }),
    prisma.emailWarmupConfig.aggregate({
      where: { workspaceId, enabled: true, status: 'ACTIVE' },
      _sum: { currentDailyLimit: true },
    }),
  ]);
  const capacity = recipients * maxPerRecipientPerDay;
  const used = demand._sum.currentDailyLimit ?? 0;
  if (used >= capacity) {
    return {
      held: true,
      reason:
        `Warmup recipients can absorb ${capacity} message(s)/day (${recipients} consented recipient(s) × ${maxPerRecipientPerDay}), ` +
        `and active warmups already target ${used}. Add more consented recipients instead of ramping volume.`,
    };
  }
  return NOT_HELD;
}

/// Folders that mean the message did not reach the inbox.
const NON_INBOX_FOLDERS = new Set(['SPAM', 'NOT_RECEIVED']);
const PLACEMENT_LOOKBACK_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Holds the ramp when this mailbox's most recent inbox placement test (last
 * 14 days, with at least one folder reported by the seed owner) shows half or
 * more of the reported seeds in spam or missing. SMTP acceptance is ~100% even
 * while every message lands in spam, so it cannot gate the ramp on its own;
 * observed placement can. No test → no hold (absence of evidence is not a FAIL).
 */
export async function getPlacementHold(mailboxId: string, now: Date = new Date()): Promise<WarmupHold> {
  const tests = await prisma.inboxPlacementTest.findMany({
    where: { mailboxId, createdAt: { gte: new Date(now.getTime() - PLACEMENT_LOOKBACK_MS) } },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { createdAt: true, results: { select: { observedFolder: true } } },
  });
  for (const test of tests) {
    const reported = test.results.filter((r) => r.observedFolder !== 'UNREPORTED');
    if (reported.length === 0) continue;
    const bad = reported.filter((r) => NON_INBOX_FOLDERS.has(r.observedFolder)).length;
    if (bad * 2 >= reported.length) {
      return {
        held: true,
        reason: `Latest placement test (${test.createdAt.toISOString().slice(0, 10)}): ${bad} of ${reported.length} reported seed(s) in spam or not received.`,
      };
    }
    return NOT_HELD;
  }
  return NOT_HELD;
}

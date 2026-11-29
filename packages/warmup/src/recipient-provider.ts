import { prisma } from '@signalforge/database';

export interface SelectedWarmupRecipient {
  id: string;
  email: string;
  name: string | null;
}

/**
 * Most warmup messages any one recipient inbox receives per day, across every
 * mailbox in the workspace. Without a cap, round-robin over a small pool floods
 * it: 3 recipients shared by two mailboxes ramping to 35/day each meant ~20
 * near-identical automated messages per inbox per day. Mailbox providers treat
 * that as bulk mail the recipient never engages with — it builds negative
 * reputation instead of positive. Override with WARMUP_MAX_PER_RECIPIENT_PER_DAY.
 */
export const DEFAULT_MAX_WARMUP_PER_RECIPIENT_PER_DAY = 2;

export function maxWarmupPerRecipientPerDay(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number.parseInt(env.WARMUP_MAX_PER_RECIPIENT_PER_DAY ?? '', 10);
  return Number.isFinite(raw) && raw >= 1 ? raw : DEFAULT_MAX_WARMUP_PER_RECIPIENT_PER_DAY;
}

export interface WarmupRecipientSelectInput {
  workspaceId: string;
  mailboxId: string;
  excludeEmail: string;
  /// When given, recipients who already have `maxPerRecipientPerDay` warmup
  /// jobs on this usage date (any mailbox in the workspace) are skipped.
  usageDate?: Date;
  maxPerRecipientPerDay?: number;
}

export interface WarmupRecipientProvider {
  select(input: WarmupRecipientSelectInput): Promise<SelectedWarmupRecipient | null>;
}

/**
 * V1 provider that picks the next authorized recipient using a round-robin
 * cursor persisted on `EmailWarmupConfig.lastRecipientId`. Recipients matching
 * the mailbox's own address are excluded so we never send warmup email to
 * ourselves, and (with a usage date) recipients at their daily cap are skipped.
 * Returns null when no recipient is eligible.
 */
export class UserConfiguredRecipientProvider implements WarmupRecipientProvider {
  async select(input: WarmupRecipientSelectInput): Promise<SelectedWarmupRecipient | null> {
    const recipients = await prisma.warmupRecipient.findMany({
      where: {
        workspaceId: input.workspaceId,
        enabled: true,
        consentConfirmed: true,
        email: { not: input.excludeEmail },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, email: true, name: true },
    });
    if (recipients.length === 0) return null;

    const usedToday = new Map<string, number>();
    const cap = input.maxPerRecipientPerDay ?? DEFAULT_MAX_WARMUP_PER_RECIPIENT_PER_DAY;
    if (input.usageDate) {
      const counts = await prisma.warmupJob.groupBy({
        by: ['recipientId'],
        where: {
          workspaceId: input.workspaceId,
          usageDate: input.usageDate,
          recipientId: { in: recipients.map((r) => r.id) },
          status: { not: 'CANCELLED' },
        },
        _count: { _all: true },
      });
      for (const row of counts) {
        if (row.recipientId) usedToday.set(row.recipientId, row._count._all);
      }
    }

    const config = await prisma.emailWarmupConfig.findUnique({
      where: { mailboxId: input.mailboxId },
      select: { lastRecipientId: true },
    });
    const lastId = config?.lastRecipientId ?? null;
    let start = 0;
    if (lastId) {
      const previousIndex = recipients.findIndex((r) => r.id === lastId);
      if (previousIndex >= 0) start = (previousIndex + 1) % recipients.length;
    }

    let selected: SelectedWarmupRecipient | undefined;
    for (let offset = 0; offset < recipients.length; offset += 1) {
      const candidate = recipients[(start + offset) % recipients.length];
      if (!candidate) continue;
      if (input.usageDate && (usedToday.get(candidate.id) ?? 0) >= cap) continue;
      selected = candidate;
      break;
    }
    if (!selected) return null;

    await prisma.emailWarmupConfig.update({
      where: { mailboxId: input.mailboxId },
      data: { lastRecipientId: selected.id },
    });
    return selected;
  }
}

export const defaultRecipientProvider = new UserConfiguredRecipientProvider();

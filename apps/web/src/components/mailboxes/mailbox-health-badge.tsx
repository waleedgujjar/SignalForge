import { SignalMeter, type SignalLevel } from '@/components/signal-meter';
import type { MailboxHealthStatus } from '@/lib/api';

const LABEL: Record<MailboxHealthStatus, string> = {
  HEALTHY: 'Healthy',
  DEGRADED: 'Degraded',
  UNHEALTHY: 'Critical',
  UNKNOWN: 'Untested',
};

const LEVEL: Record<MailboxHealthStatus, SignalLevel> = {
  HEALTHY: 4,
  DEGRADED: 2,
  UNHEALTHY: 1,
  UNKNOWN: 0,
};

/// Mailbox health on the signal meter (SignalForge's health signature).
export function MailboxHealthBadge({ status }: { status: MailboxHealthStatus }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      <SignalMeter level={LEVEL[status]} label={LABEL[status]} />
      {LABEL[status]}
    </span>
  );
}

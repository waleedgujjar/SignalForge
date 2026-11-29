import { Badge } from '@/components/ui/badge';
import { SignalMeter, type SignalLevel } from '@/components/signal-meter';
import type { DnsCheckStatus, HealthTier, ProtectionLevel } from '@/lib/api';

const TIER_LABELS: Record<HealthTier, string> = {
  EXCELLENT: 'Excellent',
  HEALTHY: 'Healthy',
  NEEDS_ATTENTION: 'Needs attention',
  AT_RISK: 'At risk',
  CRITICAL: 'Critical',
};

type BadgeVariant = 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline';

const TIER_LEVELS: Record<HealthTier, SignalLevel> = {
  EXCELLENT: 4,
  HEALTHY: 3,
  NEEDS_ATTENTION: 2,
  AT_RISK: 2,
  CRITICAL: 1,
};

/// Health tier on the signal meter (SignalForge's health signature).
export function HealthTierBadge({ tier }: { tier: HealthTier }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      <SignalMeter level={TIER_LEVELS[tier]} label={TIER_LABELS[tier]} />
      {TIER_LABELS[tier]}
    </span>
  );
}

const PROTECTION_LABELS: Record<ProtectionLevel, string> = {
  NORMAL: 'Normal',
  WARNING: 'Warning',
  AT_RISK: 'At risk',
  CRITICAL: 'Critical',
};

const PROTECTION_VARIANTS: Record<ProtectionLevel, BadgeVariant> = {
  NORMAL: 'success',
  WARNING: 'warning',
  AT_RISK: 'warning',
  CRITICAL: 'destructive',
};

export function ProtectionBadge({ level }: { level: ProtectionLevel }) {
  return <Badge variant={PROTECTION_VARIANTS[level]}>{PROTECTION_LABELS[level]}</Badge>;
}

const DNS_LABELS: Record<DnsCheckStatus, string> = {
  PASS: 'Pass',
  FAIL: 'Not found',
  INVALID: 'Invalid',
  UNKNOWN: 'Unknown',
  NOT_CHECKED: 'Not checked',
};

const DNS_VARIANTS: Record<DnsCheckStatus, BadgeVariant> = {
  PASS: 'success',
  FAIL: 'destructive',
  INVALID: 'warning',
  UNKNOWN: 'secondary',
  NOT_CHECKED: 'outline',
};

export function DnsStatusBadge({ status }: { status: DnsCheckStatus }) {
  return <Badge variant={DNS_VARIANTS[status]}>{DNS_LABELS[status]}</Badge>;
}

import { cn } from '@/lib/utils';

/// SignalForge's signature: health shown as a 4-bar signal meter, used
/// wherever mailbox or domain health appears and nowhere else.

export type SignalLevel = 0 | 1 | 2 | 3 | 4;

const HEALTH_LEVEL: Record<string, SignalLevel> = {
  HEALTHY: 4,
  EXCELLENT: 4,
  PASS: 4,
  NORMAL: 4,
  GOOD: 3,
  WATCH: 3,
  DEGRADED: 2,
  WARNING: 2,
  AT_RISK: 2,
  FAIR: 2,
  UNHEALTHY: 1,
  CRITICAL: 1,
  POOR: 1,
  FAIL: 1,
  INVALID: 1,
};

/// Maps a health/tier/status string to a meter level. Unknown → 0 (no bars lit).
export function healthToLevel(status: string | null | undefined): SignalLevel {
  return HEALTH_LEVEL[(status ?? '').toUpperCase()] ?? 0;
}

const TONE: Record<SignalLevel, string> = {
  0: 'bg-current',
  1: 'bg-red-600',
  2: 'bg-amber-600',
  3: 'bg-green-600',
  4: 'bg-green-600',
};

export function SignalMeter({
  level,
  label,
  className,
}: {
  level: SignalLevel;
  /// Accessible description, e.g. "Healthy".
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label ?? `Signal ${level} of 4`}
      title={label}
      className={cn('inline-flex h-3 items-end gap-[2px] text-muted-foreground/30', className)}
    >
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={cn('w-[3px] rounded-[1px]', bar <= level ? TONE[level] : 'bg-current')}
          style={{ height: `${bar * 3}px` }}
        />
      ))}
    </span>
  );
}

/// Meter plus the status word, for places that showed a health badge.
export function HealthSignal({ status, className }: { status: string | null | undefined; className?: string }) {
  const text = (status ?? 'Unknown').toLowerCase().replace(/_/g, ' ');
  const label = text.charAt(0).toUpperCase() + text.slice(1);
  return (
    <span className={cn('inline-flex items-center gap-2 text-xs text-muted-foreground', className)}>
      <SignalMeter level={healthToLevel(status)} label={label} />
      {label}
    </span>
  );
}

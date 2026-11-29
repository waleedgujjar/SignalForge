import Link from 'next/link';
import { cn } from '@/lib/utils';

type LogoProps = {
  className?: string;
  href?: string | null;
  size?: 'sm' | 'md' | 'lg';
};

const sizeStyles = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl',
} as const;

export function Logo({ className, href = '/', size = 'md' }: LogoProps) {
  const mark = (
    <span className={cn('inline-flex items-baseline font-semibold text-foreground', sizeStyles[size], className)}>
      SignalForge
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="inline-block no-underline" aria-label="SignalForge">
        {mark}
      </Link>
    );
  }

  return mark;
}

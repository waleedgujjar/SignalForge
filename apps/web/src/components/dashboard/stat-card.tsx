import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';

type StatCardProps = {
  title: string;
  value: string | number;
  description?: string;
  /// Kept for API compatibility; stat cards show the number, not an icon.
  icon?: React.ComponentType<{ className?: string }>;
  trend?: {
    value: string;
    positive?: boolean;
  };
  /// Kept for API compatibility; accents are not used on stat cards.
  accent?: 'blue' | 'violet' | 'emerald' | 'amber';
  className?: string;
};

/// A label, a figure and its change. Nothing decorative.
export function StatCard({ title, value, description, trend, className }: StatCardProps) {
  return (
    <Card className={cn('shadow-none', className)}>
      <CardContent className="space-y-3 p-5">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="font-mono text-3xl font-medium tabular-nums text-foreground">{value}</p>
        {(description || trend) && (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {trend && (
              <span className={cn('font-mono tabular-nums', trend.positive ? 'text-green-700' : 'text-red-700')}>
                {trend.positive ? '+' : ''}
                {trend.value}
              </span>
            )}
            {description && <span>{description}</span>}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

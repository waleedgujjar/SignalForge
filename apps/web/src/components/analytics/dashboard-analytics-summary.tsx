'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatRate } from '@/components/analytics/kpi-card';
import { fetchAnalyticsOverview, type AnalyticsQuery } from '@/lib/api';

const LAST_7_DAYS: AnalyticsQuery = { period: '7d' };

/// Compact read-only strip on the dashboard. The full breakdown lives at
/// /analytics; this only surfaces the four headline numbers.
export function DashboardAnalyticsSummary() {
  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview', LAST_7_DAYS],
    queryFn: () => fetchAnalyticsOverview(LAST_7_DAYS),
  });

  const overview = overviewQuery.data;

  const tiles = [
    { label: 'Emails sent', value: overview ? overview.counters.sent.toLocaleString() : '—' },
    { label: 'Accept rate (SMTP)', value: overview ? `${overview.rates.deliveryRate}%` : '—' },
    { label: 'Replies', value: overview ? overview.counters.replies.toLocaleString() : '—' },
    {
      label: 'Positive replies',
      value: overview ? formatRate(overview.replies.positiveRateOfReplies) : '—',
    },
  ];

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-3">
          <CardTitle>Last 7 days</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/analytics">Analytics</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {overviewQuery.isLoading ? (
          <div className="space-y-3">
            {tiles.map((tile) => (
              <Skeleton key={tile.label} className="h-10" />
            ))}
          </div>
        ) : (
          <dl className="divide-y divide-border">
            {tiles.map((tile) => (
              <div key={tile.label} className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-muted-foreground">{tile.label}</dt>
                <dd className="font-mono text-xl font-medium tabular-nums">{tile.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

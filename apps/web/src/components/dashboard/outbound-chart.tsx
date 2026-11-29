'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchDeliverabilityTimeline } from '@/lib/api';

const EMBER = '#C2491D';
const NEUTRAL = '#A3A3A3';
const GRID = '#EDEDED';
const AXIS = '#737373';

function shortDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/// The dashboard's main chart: emails sent per day (ember) against bounces
/// (neutral) over the last 30 days. "Sent" means accepted by the SMTP server.
export function OutboundChart() {
  const query = useQuery({
    queryKey: ['deliverability', 'timeline', '30d'],
    queryFn: () => fetchDeliverabilityTimeline('30d'),
  });
  const points = (query.data?.points ?? []).map((p) => ({ ...p, label: shortDate(p.date) }));
  const totalSent = points.reduce((sum, p) => sum + p.sent, 0);
  const totalBounced = points.reduce((sum, p) => sum + p.bounced, 0);

  return (
    <Card className="shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
        <div className="space-y-1">
          <CardTitle>Sending, last 30 days</CardTitle>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-sm" style={{ background: EMBER }} />
              Sent <span className="font-mono tabular-nums text-foreground">{totalSent.toLocaleString()}</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-sm" style={{ background: NEUTRAL }} />
              Bounced <span className="font-mono tabular-nums text-foreground">{totalBounced.toLocaleString()}</span>
            </span>
          </div>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/deliverability">Deliverability</Link>
        </Button>
      </CardHeader>
      <CardContent className="h-72 pt-2">
        {query.isLoading ? (
          <Skeleton className="h-full w-full" />
        ) : points.length === 0 || totalSent === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Nothing sent in the last 30 days
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: -16 }}>
              <defs>
                <linearGradient id="sentFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={EMBER} stopOpacity={0.16} />
                  <stop offset="100%" stopColor={EMBER} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tick={{ fill: AXIS, fontSize: 12, fontFamily: 'var(--font-geist-mono)' }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                width={40}
                tick={{ fill: AXIS, fontSize: 12, fontFamily: 'var(--font-geist-mono)' }}
              />
              <Tooltip
                cursor={{ stroke: '#D4D4D4' }}
                contentStyle={{ borderRadius: 8, border: '1px solid #E8E8E8', boxShadow: '0 8px 24px rgba(0,0,0,0.06)', fontSize: 12 }}
              />
              <Area type="monotone" dataKey="sent" name="Sent" stroke={EMBER} strokeWidth={2} fill="url(#sentFill)" />
              <Area type="monotone" dataKey="bounced" name="Bounced" stroke={NEUTRAL} strokeWidth={1.5} fill="transparent" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

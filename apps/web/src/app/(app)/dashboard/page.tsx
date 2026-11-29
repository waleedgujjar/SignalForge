'use client';

import Link from 'next/link';
import { Mail, Megaphone, Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { fetchMailboxes, fetchCampaigns, fetchLeads, fetchHealth } from '@/lib/api';
import { DashboardAnalyticsSummary } from '@/components/analytics/dashboard-analytics-summary';
import { PageHeader } from '@/components/dashboard/page-header';
import { StatCard } from '@/components/dashboard/stat-card';
import { OutboundChart } from '@/components/dashboard/outbound-chart';
import { HealthSignal } from '@/components/signal-meter';
import { EmptyState } from '@/components/dashboard/empty-state';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-provider';

const statusVariant: Record<string, 'default' | 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  CONNECTED: 'success',
  PAUSED: 'warning',
  DRAFT: 'secondary',
  COMPLETED: 'default',
  DISCONNECTED: 'destructive',
  ERROR: 'destructive',
};

export default function DashboardPage() {
  const { workspace, isAuthenticated } = useAuth();

  const { data: mailboxes, isLoading: loadingMailboxes } = useQuery({
    queryKey: ['mailboxes'],
    queryFn: () => fetchMailboxes(),
    enabled: isAuthenticated,
  });

  const { data: campaignsData, isLoading: loadingCampaigns } = useQuery({
    queryKey: ['campaigns', { page: '1', limit: '5' }],
    queryFn: () => fetchCampaigns({ page: '1', limit: '5' }),
    enabled: isAuthenticated,
  });

  const { data: leadsData, isLoading: loadingLeads } = useQuery({
    queryKey: ['leads', { page: '1', limit: '1' }],
    queryFn: () => fetchLeads({ page: '1', limit: '1' }),
    enabled: isAuthenticated,
  });

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 30_000,
  });

  const statsLoading = loadingMailboxes || loadingCampaigns || loadingLeads;

  const campaigns = campaignsData?.data ?? [];
  const totalCampaigns = campaignsData?.pagination?.total ?? 0;
  const totalLeads = leadsData?.pagination?.total ?? 0;
  const totalMailboxes = mailboxes?.length ?? 0;
  const activeCampaigns = campaigns.filter((c) => c.status === 'ACTIVE').length;
  const connectedMailboxes = mailboxes?.filter((m) => m.status === 'ACTIVE').length ?? 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Overview"
        description={workspace?.name ? `${workspace.name} · campaigns, mailboxes and sending` : 'Campaigns, mailboxes and sending'}
        actions={
          <Button asChild className="gap-2">
            <Link href="/campaigns">
              <Plus className="h-4 w-4" />
              New campaign
            </Link>
          </Button>
        }
      />

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statsLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="shadow-none">
              <CardContent className="p-5">
                <Skeleton className="mb-3 h-4 w-24" />
                <Skeleton className="mb-2 h-8 w-20" />
                <Skeleton className="h-3 w-32" />
              </CardContent>
            </Card>
          ))
        ) : (
          <>
        <StatCard
          title="Campaigns"
          value={totalCampaigns}
          description={`${activeCampaigns} active`}
        />
        <StatCard
          title="Leads"
          value={totalLeads.toLocaleString()}
        />
        <StatCard
          title="Mailboxes"
          value={totalMailboxes}
          description={`${connectedMailboxes} connected`}
        />
        <StatCard
          title="API"
          value={health?.status === 'ok' ? 'Up' : 'Down'}
          description={health?.version ? `v${health.version}` : undefined}
        />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <OutboundChart />
        </div>
        <DashboardAnalyticsSummary />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Campaigns */}
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle>Recent campaigns</CardTitle>
              <span className="font-mono text-xs text-muted-foreground">{totalCampaigns} total</span>
            </div>
          </CardHeader>
          <CardContent>
            {campaigns.length === 0 ? (
              <EmptyState
                icon={Megaphone}
                title="No campaigns yet"
                description="Create your first outbound campaign to start reaching prospects."
                className="py-8"
              />
            ) : (
              <div className="divide-y divide-border">
                {campaigns.slice(0, 5).map((campaign) => (
                  <Link
                    key={campaign.id}
                    href={`/campaigns/${campaign.id}`}
                    className="-mx-2 flex items-center justify-between rounded-md px-2 py-3 no-underline transition-colors hover:bg-secondary"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {campaign.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {campaign._count?.campaignLeads ?? 0} leads · {campaign._count?.mailboxes ?? 0} mailboxes
                      </p>
                    </div>
                    <Badge variant={statusVariant[campaign.status] ?? 'secondary'} className="ml-3">
                      {campaign.status.charAt(0) + campaign.status.slice(1).toLowerCase()}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Mailbox Health */}
        <Card className="shadow-none">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle>Mailbox health</CardTitle>
              <span className="font-mono text-xs text-muted-foreground">{totalMailboxes} total</span>
            </div>
          </CardHeader>
          <CardContent>
            {!mailboxes || mailboxes.length === 0 ? (
              <EmptyState
                icon={Mail}
                title="No mailboxes connected"
                description="Connect your first SMTP mailbox to start sending outbound emails."
                className="py-8"
              />
            ) : (
              <div className="space-y-4">
                {mailboxes.slice(0, 5).map((mailbox) => {
                  const usage = mailbox.dailySendingLimit
                    ? Math.round((mailbox.currentDailyUsage / mailbox.dailySendingLimit) * 100)
                    : 0;

                  return (
                    <div key={mailbox.id} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">
                            {mailbox.emailAddress}
                          </p>
                        </div>
                        <HealthSignal status={mailbox.healthStatus} className="ml-3" />
                      </div>
                      <div className="flex items-center gap-3">
                        <Progress value={usage} className="h-1.5 flex-1" />
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {mailbox.currentDailyUsage}/{mailbox.dailySendingLimit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Platform features */}
      <Card className="shadow-none">
        <CardHeader className="pb-3">
          <CardTitle>In this workspace</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Multiple SMTP', desc: 'Encrypted credentials' },
              { label: 'Rotation', desc: 'Health-aware sending' },
              { label: 'Variables', desc: 'Merge fields and spintax' },
              { label: 'Campaigns', desc: 'Search and pagination' },
              { label: 'Country filters', desc: 'Target by geography' },
              { label: 'Verification', desc: 'Checked before sending' },
              { label: 'Suppression', desc: 'Never email opt-outs again' },
              { label: 'Pause and resume', desc: 'Per campaign and mailbox' },
            ].map((feature) => (
              <div key={feature.label}>
                <dt className="text-foreground">{feature.label}</dt>
                <dd className="text-muted-foreground">{feature.desc}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

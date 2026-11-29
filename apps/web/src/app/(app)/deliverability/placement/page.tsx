'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Send } from 'lucide-react';

import { PageHeader } from '@/components/dashboard/page-header';
import { EmptyState } from '@/components/dashboard/empty-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  createPlacementTest,
  fetchCampaigns,
  fetchMailboxes,
  fetchPlacementComparison,
  fetchPlacementTests,
  reportPlacementResult,
  type PlacementFolder,
  type PlacementTest,
} from '@/lib/api';

const FOLDER_OPTIONS: Array<{ value: PlacementFolder; label: string }> = [
  { value: 'UNREPORTED', label: 'Not checked yet' },
  { value: 'PRIMARY', label: 'Gmail: Primary' },
  { value: 'PROMOTIONS', label: 'Gmail: Promotions' },
  { value: 'UPDATES', label: 'Gmail: Updates' },
  { value: 'INBOX', label: 'Inbox (Outlook/Yahoo/other)' },
  { value: 'SPAM', label: 'Spam / Junk' },
  { value: 'NOT_RECEIVED', label: 'Not received' },
  { value: 'OTHER', label: 'Other folder' },
];

const NONE = '__none__';
const SEEDS_STORAGE_KEY = 'signalforge.placement.seeds';

function pct(part: number, whole: number): string {
  return whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`;
}

export default function InboxPlacementPage() {
  const queryClient = useQueryClient();
  const [mailboxId, setMailboxId] = useState('');
  const [campaignId, setCampaignId] = useState(NONE);
  const [seeds, setSeeds] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [trackOpens, setTrackOpens] = useState(false);

  // Remember the seed list between tests (per browser only).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SEEDS_STORAGE_KEY);
      if (saved) setSeeds(saved);
    } catch {
      // Storage unavailable — the field simply starts empty.
    }
  }, []);

  const mailboxesQuery = useQuery({ queryKey: ['mailboxes', 'placement'], queryFn: () => fetchMailboxes() });
  const campaignsQuery = useQuery({
    queryKey: ['campaigns', 'placement'],
    queryFn: () => fetchCampaigns({ limit: '100' }),
  });
  const testsQuery = useQuery({ queryKey: ['placement-tests'], queryFn: () => fetchPlacementTests({ limit: 20 }) });
  const compareQuery = useQuery({ queryKey: ['placement-tests', 'compare'], queryFn: () => fetchPlacementComparison(30) });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['placement-tests'] });
  };

  const seedList = seeds
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const usingCampaign = campaignId !== NONE;

  const sendMutation = useMutation({
    mutationFn: () =>
      createPlacementTest({
        mailboxId,
        campaignId: usingCampaign ? campaignId : null,
        seedEmails: seedList,
        ...(subject.trim() ? { subject } : {}),
        ...(body.trim() ? { body } : {}),
        ...(usingCampaign ? {} : { trackOpens }),
      }),
    onSuccess: (test) => {
      try {
        window.localStorage.setItem(SEEDS_STORAGE_KEY, seeds);
      } catch {
        // Ignore — remembering seeds is a convenience only.
      }
      toast.success(`Sent to ${test.summary.sent} of ${test.summary.total} seed inbox(es). Check each inbox and record the folder.`);
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const activeMailboxes = (mailboxesQuery.data ?? []).filter((m) => m.status === 'ACTIVE');
  const canSend =
    mailboxId !== '' &&
    seedList.length > 0 &&
    seedList.length <= 10 &&
    (usingCampaign || (subject.trim() !== '' && body.trim() !== '')) &&
    !sendMutation.isPending;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="w-fit">
        <Link href="/deliverability">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to deliverability
        </Link>
      </Button>

      <PageHeader
        title="Inbox placement tests"
        description="Send one controlled email to seed inboxes you own, then record which folder it landed in."
      />

      <Card className="border-amber-500/40 bg-amber-500/5">
        <CardContent className="space-y-1 pt-6 text-sm">
          <p>
            <span className="font-medium">An SMTP &quot;accepted&quot; does not mean inbox.</span> Mailbox providers
            accept a message first and choose the folder afterwards, so SignalForge cannot see where a message landed.
            The folder below is only what you report after opening each seed inbox.
          </p>
          <p className="text-muted-foreground">
            Use inboxes you own on the providers your leads use (Gmail, Outlook, Yahoo, a Google Workspace address). Fresh
            seeds that have not received your warmup or test mail give the clearest read.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">New test</CardTitle>
          <CardDescription>
            Sent exactly like a campaign email: same From, unsubscribe header and footer, link host, and (if on) tracking
            image. Up to 10 seeds per test, 30 test sends per mailbox per day.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Sending mailbox</Label>
              <Select value={mailboxId} onValueChange={setMailboxId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a mailbox" />
                </SelectTrigger>
                <SelectContent>
                  {activeMailboxes.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.emailAddress}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Content</Label>
              <Select value={campaignId} onValueChange={setCampaignId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Write a message below</SelectItem>
                  {(campaignsQuery.data?.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      First email of: {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="seeds">Seed inboxes you own</Label>
            <Textarea
              id="seeds"
              rows={3}
              value={seeds}
              onChange={(e) => setSeeds(e.target.value)}
              placeholder="seed1@gmail.com, seed2@outlook.com"
            />
            <p className="text-xs text-muted-foreground">{seedList.length} of 10 seeds</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="subject">Subject {usingCampaign && <span className="text-muted-foreground">(optional override)</span>}</Label>
            <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="body">Body {usingCampaign && <span className="text-muted-foreground">(optional override)</span>}</Label>
            <Textarea id="body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>

          {!usingCampaign && (
            <div className="flex items-center justify-between gap-4 rounded-md border border-border p-3">
              <div>
                <Label htmlFor="placement-track">Include open-tracking image</Label>
                <p className="text-xs text-muted-foreground">
                  Run once with and once without to see whether tracking affects placement.
                </p>
              </div>
              <Switch id="placement-track" checked={trackOpens} onCheckedChange={setTrackOpens} />
            </div>
          )}

          <Button disabled={!canSend} onClick={() => sendMutation.mutate()}>
            <Send className="mr-2 h-4 w-4" />
            {sendMutation.isPending ? 'Sending…' : `Send test to ${seedList.length} seed(s)`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Comparison — last 30 days</CardTitle>
          <CardDescription>Reported folders only, per sending mailbox and seed provider.</CardDescription>
        </CardHeader>
        <CardContent>
          {compareQuery.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : (compareQuery.data?.mailboxes ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No tests yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Mailbox</th>
                    <th className="py-2 pr-4 font-medium">Provider</th>
                    <th className="py-2 pr-4 font-medium">Reported</th>
                    <th className="py-2 pr-4 font-medium">Inbox</th>
                    <th className="py-2 pr-4 font-medium">Spam / missing</th>
                  </tr>
                </thead>
                <tbody>
                  {(compareQuery.data?.mailboxes ?? []).flatMap((m) =>
                    Object.entries(m.byProvider).map(([provider, c]) => (
                      <tr key={`${m.mailboxId}-${provider}`} className="border-t border-border">
                        <td className="py-2 pr-4">{m.fromEmail}</td>
                        <td className="py-2 pr-4">{provider}</td>
                        <td className="py-2 pr-4">
                          {c.reported} / {c.sent}
                        </td>
                        <td className="py-2 pr-4">{pct(c.inbox, c.reported)}</td>
                        <td className="py-2 pr-4">{pct(c.spam, c.reported)}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {testsQuery.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : (testsQuery.data?.tests ?? []).length === 0 ? (
        <EmptyState title="No placement tests yet" description="Send a test to your seed inboxes to see real placement." />
      ) : (
        <div className="space-y-4">
          {(testsQuery.data?.tests ?? []).map((test) => (
            <PlacementTestCard key={test.id} test={test} onReported={refresh} />
          ))}
        </div>
      )}
    </>
  );
}

function PlacementTestCard({ test, onReported }: { test: PlacementTest; onReported: () => void }) {
  const mutation = useMutation({
    mutationFn: (input: { resultId: string; folder: PlacementFolder }) =>
      reportPlacementResult(test.id, input.resultId, { observedFolder: input.folder }),
    onSuccess: onReported,
    onError: (err: Error) => toast.error(err.message),
  });
  const s = test.summary;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">
          {test.fromEmail} — &quot;{test.subject}&quot;
        </CardTitle>
        <CardDescription>
          {new Date(test.createdAt).toLocaleString()}
          {test.campaign ? ` · campaign: ${test.campaign.name}` : ''} · tracking image {test.trackOpens ? 'on' : 'off'} ·{' '}
          {s.reported} of {s.sent} reported: {s.inbox} inbox, {s.spam} spam/missing
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {test.results.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2">
            <div className="min-w-0">
              <p className="truncate text-sm">{r.seedEmail}</p>
              <p className="text-xs text-muted-foreground">
                {r.provider} · {r.sendStatus === 'FAILED' ? `send failed: ${r.sendError ?? 'unknown error'}` : r.sendStatus.toLowerCase()}
              </p>
            </div>
            <Select
              value={r.observedFolder}
              disabled={r.sendStatus !== 'SENT' || mutation.isPending}
              onValueChange={(folder) => mutation.mutate({ resultId: r.id, folder: folder as PlacementFolder })}
            >
              <SelectTrigger className="h-8 w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FOLDER_OPTIONS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

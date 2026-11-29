import Link from 'next/link';
import { ArrowRight, Globe, Mail, Repeat, Shield, ShieldCheck, Variable } from 'lucide-react';
import { Logo } from '@/components/logo';
import { HealthStatus } from '@/components/health-status';
import { Button } from '@/components/ui/button';
import { SignalMeter } from '@/components/signal-meter';

const features = [
  {
    icon: Mail,
    title: 'Your own mailboxes',
    description: 'Connect as many SMTP accounts as you run. Credentials are encrypted at rest.',
  },
  {
    icon: Repeat,
    title: 'Health-aware rotation',
    description: 'Sends spread across mailboxes and skip any whose health drops.',
  },
  {
    icon: Variable,
    title: 'Merge fields and spintax',
    description: 'Each email is rendered per lead, with variations so no two read the same.',
  },
  {
    icon: ShieldCheck,
    title: 'Verification before sending',
    description: 'Invalid and risky addresses are caught before they cost you a bounce.',
  },
  {
    icon: Globe,
    title: 'Country filters',
    description: 'Target leads by country, region and city for relevance and compliance.',
  },
  {
    icon: Shield,
    title: 'Suppression lists',
    description: 'Unsubscribes, bounces and blocked domains are never emailed again.',
  },
];

/// A real-looking view of the product: one campaign, its sequence, and the
/// mailboxes it rotates through with their health on the signal meter.
function ProductPreview() {
  const steps = [
    { day: 'Day 1', subject: 'Quick question about {{company}}', sent: 184 },
    { day: 'Day 3', subject: 'Re: Quick question about {{company}}', sent: 151 },
    { day: 'Day 7', subject: 'Closing the loop', sent: 97 },
  ];
  const mailboxes = [
    { email: 'maya@northwindstudio.co', level: 4 as const, used: '38 / 50' },
    { email: 'sam@northwindstudio.co', level: 4 as const, used: '41 / 50' },
    { email: 'hello@northwind-mail.co', level: 2 as const, used: 'paused' },
  ];
  return (
    <div className="rounded-2xl border border-border bg-card p-2 shadow-[0_24px_64px_rgba(0,0,0,0.4)]">
      <div className="rounded-xl border border-border bg-background">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <p className="text-sm text-foreground">Agency founders, UK</p>
            <p className="font-mono text-xs text-muted-foreground">412 leads · 398 verified · 9 suppressed</p>
          </div>
          <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-ember" />
            Sending
          </span>
        </div>

        <div className="space-y-1 px-3 py-3">
          {steps.map((step, i) => (
            <div key={step.day} className="flex items-center gap-4 rounded-lg px-2 py-2">
              <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{step.day}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                {step.subject.split('{{company}}').map((part, j, arr) => (
                  <span key={j}>
                    {part}
                    {j < arr.length - 1 && (
                      <span className="rounded bg-secondary px-1 font-mono text-xs text-ember">company</span>
                    )}
                  </span>
                ))}
              </span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">{step.sent}</span>
              {i < steps.length - 1 && <span className="sr-only">then</span>}
            </div>
          ))}
        </div>

        <div className="border-t border-border px-5 py-4">
          <p className="mb-3 text-xs text-muted-foreground">Rotating across</p>
          <div className="space-y-3">
            {mailboxes.map((mb) => (
              <div key={mb.email} className="flex items-center gap-3">
                <SignalMeter level={mb.level} label={mb.level === 4 ? 'Healthy' : 'Degraded'} />
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{mb.email}</span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{mb.used}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="sf-dark min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Logo size="md" />
        <nav className="flex items-center gap-6">
          <Link href="/login" className="text-sm text-muted-foreground no-underline transition-colors hover:text-foreground">
            Sign in
          </Link>
          <Button size="sm" asChild>
            <Link href="/signup">Get started</Link>
          </Button>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 pt-16 md:pt-24 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6 animate-slide-up">
          <h1 className="text-balance text-[40px] font-medium leading-[1.05] tracking-[-0.02em] text-foreground md:text-[56px] md:tracking-[-0.03em]">
            Cold email from your own mailboxes, checked before every send
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
            Connect your SMTP accounts, verify and suppress leads, and run personalized sequences that rotate
            across the mailboxes still in good health.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button size="lg" asChild className="h-11 gap-2 px-5">
              <Link href="/signup">
                Start for free
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button variant="outline" size="lg" asChild className="h-11 px-5">
              <Link href="/dashboard">View dashboard</Link>
            </Button>
          </div>
        </div>
        <ProductPreview />
      </section>

      <section className="mx-auto max-w-6xl border-t border-border px-6 py-20">
        <h2 className="mb-10 max-w-lg text-2xl font-medium text-foreground">What runs a campaign</h2>
        <div className="grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="space-y-2">
              <f.icon className="h-4 w-4 stroke-[1.5] text-muted-foreground" />
              <h3 className="text-sm font-medium text-foreground">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{f.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-24">
        <div className="grid gap-6 md:grid-cols-2">
          <HealthStatus />
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6">
          <Logo href="/" size="sm" />
          <p className="text-xs text-muted-foreground">&copy; {new Date().getFullYear()} SignalForge</p>
        </div>
      </footer>
    </main>
  );
}

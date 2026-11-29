/// Pre-launch deliverability checks that look at how the message is built and
/// who it goes to, beyond DNS authentication. All are warnings: they explain a
/// likely spam-folder cause but never block a launch.

import { isPublicLinkBase, linkAlignment, parseTrackingHosts, resolveLinkBase } from '@signalforge/email';
import type { ValidationCheck } from './types.js';

export interface LinkHostEnv {
  apiUrl?: string | null;
  publicApiUrl?: string | null;
  trackingHosts?: string | null;
}

/**
 * Every campaign email carries an unsubscribe link and (with open tracking) a
 * pixel. When those live on a different domain than the From address — e.g.
 * mail from rankologic.com linking to api.websiterankerrs.tech — filters see a
 * sender/link mismatch, a classic phishing pattern.
 */
export function linkAlignmentChecks(sendingDomains: Iterable<string>, env: LinkHostEnv): ValidationCheck[] {
  if (!env.apiUrl) return [];
  const trackingHosts = parseTrackingHosts(env.trackingHosts);
  const checks: ValidationCheck[] = [];
  for (const domain of sendingDomains) {
    const fromEmail = `sender@${domain}`;
    const base = resolveLinkBase(fromEmail, { apiUrl: env.apiUrl, publicApiUrl: env.publicApiUrl, trackingHosts });
    // A link recipients cannot open is a dead unsubscribe link (and an invalid
    // one-click List-Unsubscribe header) in every email — block the launch.
    if (!isPublicLinkBase(base)) {
      checks.push({
        id: `link_public_${domain}`,
        label: `Unsubscribe link — ${domain}`,
        passed: false,
        severity: 'error',
        message:
          `Unsubscribe and tracking links would point to ${base}, which recipients cannot open. ` +
          'Set PUBLIC_API_URL to the public API address (e.g. https://api.websiterankerrs.tech) or configure TRACKING_HOSTS.',
      });
      continue;
    }
    const alignment = linkAlignment(fromEmail, base);
    checks.push({
      id: `link_alignment_${domain}`,
      label: `Link domain — ${domain}`,
      passed: alignment.aligned,
      severity: 'warning',
      message: alignment.aligned
        ? undefined
        : `Unsubscribe and tracking links point to ${alignment.linkHost}, not ${domain}. ` +
          `Links on a different domain than the sender are a spam signal. Point a host such as link.${domain} ` +
          `at the API and add "${domain}=https://link.${domain}" to TRACKING_HOSTS.`,
    });
  }
  return checks;
}

export function openTrackingCheck(trackOpens: boolean): ValidationCheck {
  return {
    id: 'open_tracking',
    label: 'Open tracking',
    passed: !trackOpens,
    severity: 'warning',
    message: trackOpens
      ? 'Open tracking adds a hidden 1x1 image. Hidden tracking images are a negative signal for young domains, ' +
        'and opens are unreliable anyway (image proxies, blocking, scanners). Consider turning it off for this campaign.'
      : undefined,
  };
}

export function recentContactCheck(recentlyContacted: number, total: number, days: number): ValidationCheck {
  return {
    id: 'recent_contact',
    label: 'Recently emailed leads',
    passed: recentlyContacted === 0,
    severity: 'warning',
    message:
      recentlyContacted === 0
        ? undefined
        : `${recentlyContacted} of ${total} lead(s) already received an email from another campaign in the last ${days} days. ` +
          'Repeatedly emailing the same people who do not engage teaches their mailbox provider to filter you.',
  };
}

export interface PlacementTestSnapshot {
  createdAt: Date;
  results: Array<{ observedFolder: string }>;
}

/**
 * Uses only folders reported by the seed owner. No test, or a test with no
 * reports, is reported as missing evidence — never as a pass.
 */
export function placementEvidenceCheck(tests: PlacementTestSnapshot[], lookbackDays: number): ValidationCheck {
  const base = { id: 'placement_evidence', label: 'Inbox placement test', severity: 'warning' as const };
  const latest = tests
    .slice()
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .find((t) => t.results.some((r) => r.observedFolder !== 'UNREPORTED'));
  if (!latest) {
    return {
      ...base,
      passed: false,
      message: `No inbox placement test with reported results in the last ${lookbackDays} days for the sending mailbox(es). ` +
        'SMTP acceptance does not show whether mail reaches the inbox — run a placement test to seed inboxes you own first.',
    };
  }
  const reported = latest.results.filter((r) => r.observedFolder !== 'UNREPORTED');
  const spam = reported.filter((r) => r.observedFolder === 'SPAM' || r.observedFolder === 'NOT_RECEIVED').length;
  const date = latest.createdAt.toISOString().slice(0, 10);
  return {
    ...base,
    passed: spam === 0,
    message:
      spam === 0
        ? undefined
        : `Latest placement test (${date}): ${spam} of ${reported.length} reported seed(s) landed in spam or were not received.`,
  };
}

/// Composition of an outbound campaign message, shared by the email worker and
/// inbox placement tests so a placement test is built exactly like a real send.

export const UNSUBSCRIBE_FOOTER_TEXT = "If you'd rather not hear from me again:";

/**
 * Parses TRACKING_HOSTS: a comma-separated list of `sending-domain=https://host`
 * pairs, e.g. `rankologic.com=https://link.rankologic.com`. Invalid entries are
 * ignored rather than throwing, so a typo can never stop sending — the message
 * just falls back to the API host.
 */
export function parseTrackingHosts(raw: string | null | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!raw) return map;
  for (const pair of raw.split(',')) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    const domain = pair.slice(0, eq).trim().toLowerCase();
    const url = pair.slice(eq + 1).trim().replace(/\/+$/, '');
    if (!domain || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) continue;
    map[domain] = url;
  }
  return map;
}

export function emailDomain(email: string | null | undefined): string | null {
  const at = (email ?? '').lastIndexOf('@');
  if (at === -1) return null;
  return email!.slice(at + 1).trim().toLowerCase() || null;
}

/**
 * The base URL for unsubscribe and open-tracking links in mail sent from
 * `fromEmail`: the branded host configured for that sending domain when there
 * is one, else the public API URL, else the API URL.
 */
export function resolveLinkBase(
  fromEmail: string,
  opts: { apiUrl: string; publicApiUrl?: string | null; trackingHosts?: Record<string, string> },
): string {
  const domain = emailDomain(fromEmail);
  const branded = domain ? opts.trackingHosts?.[domain] : undefined;
  return (branded ?? opts.publicApiUrl ?? opts.apiUrl).replace(/\/+$/, '');
}

/**
 * Whether recipients can open a link on this base URL: HTTPS on a public,
 * fully-qualified hostname. Internal Docker names (http://api:4000), localhost
 * and bare IPs fail — in an email they produce a dead unsubscribe link and a
 * broken image, which also invalidates the one-click List-Unsubscribe header.
 */
export function isPublicLinkBase(base: string): boolean {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:') return false;
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) return false;
  return true;
}

/// Last two DNS labels. Good enough for the generic TLDs in use (.com, .tech);
/// it would treat `x.co.uk` and `y.co.uk` as the same domain, which only makes
/// the alignment check more lenient, never stricter.
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  return labels.slice(-2).join('.');
}

export interface LinkAlignment {
  aligned: boolean;
  fromDomain: string | null;
  linkHost: string;
  linkDomain: string;
}

/**
 * Whether links embedded in the message live on the same registrable domain as
 * the visible From address. Links on an unrelated domain (for example mail from
 * rankologic.com whose unsubscribe link points at api.websiterankerrs.tech) are
 * a phishing-style mismatch that spam filters penalise.
 */
export function linkAlignment(fromEmail: string, linkBase: string): LinkAlignment {
  const fromDomain = emailDomain(fromEmail);
  let linkHost = '';
  try {
    linkHost = new URL(linkBase).hostname.toLowerCase();
  } catch {
    linkHost = linkBase.toLowerCase();
  }
  const linkDomain = registrableDomain(linkHost);
  return {
    aligned: fromDomain != null && registrableDomain(fromDomain) === linkDomain,
    fromDomain,
    linkHost,
    linkDomain,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface BuiltCampaignMessage {
  text: string;
  html: string;
}

/**
 * Plain-text and HTML parts for an already-rendered body (variables and spintax
 * resolved). Both parts carry a visible opt-out; the HTML part carries the open
 * tracking image only when a pixel URL is given.
 */
export function buildCampaignMessage(input: {
  renderedBody: string;
  unsubscribeUrl: string;
  pixelUrl?: string | null;
}): BuiltCampaignMessage {
  const text = `${input.renderedBody}\n\n${UNSUBSCRIBE_FOOTER_TEXT} ${input.unsubscribeUrl}`;
  const pixel = input.pixelUrl
    ? `<img src="${input.pixelUrl}" alt="" width="1" height="1" style="display:none;width:1px;height:1px;border:0;overflow:hidden" />`
    : '';
  const html = `${input.renderedBody.replace(/\n/g, '<br>')}<br><br><span style="font-size:12px;color:#6b7280">${UNSUBSCRIBE_FOOTER_TEXT} <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#6b7280">unsubscribe</a></span>${pixel}`;
  return { text, html };
}

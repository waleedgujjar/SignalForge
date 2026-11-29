import { describe, expect, it } from 'vitest';
import {
  UNSUBSCRIBE_FOOTER_TEXT,
  buildCampaignMessage,
  isPublicLinkBase,
  linkAlignment,
  parseTrackingHosts,
  registrableDomain,
  resolveLinkBase,
} from './campaign-message.js';
import { ehloNameFor } from './smtp-provider.js';

describe('parseTrackingHosts', () => {
  it('parses domain=https://host pairs and lowercases domains', () => {
    expect(
      parseTrackingHosts('Rankologic.com=https://link.rankologic.com/, websiterankerrs.tech=https://link.websiterankerrs.tech'),
    ).toEqual({
      'rankologic.com': 'https://link.rankologic.com',
      'websiterankerrs.tech': 'https://link.websiterankerrs.tech',
    });
  });

  it('ignores malformed entries and non-https hosts instead of throwing', () => {
    expect(parseTrackingHosts('bad, x.com=http://link.x.com, y.com=https://link.y.com/path, =https://a.com')).toEqual({});
    expect(parseTrackingHosts(undefined)).toEqual({});
  });
});

describe('resolveLinkBase', () => {
  const trackingHosts = { 'rankologic.com': 'https://link.rankologic.com' };

  it('uses the branded host configured for the sending domain', () => {
    expect(resolveLinkBase('waleed@rankologic.com', { apiUrl: 'https://api.websiterankerrs.tech', trackingHosts })).toBe(
      'https://link.rankologic.com',
    );
  });

  it('falls back to the API URL for domains without a branded host', () => {
    expect(
      resolveLinkBase('waleed@websiterankerrs.tech', { apiUrl: 'https://api.websiterankerrs.tech/', trackingHosts }),
    ).toBe('https://api.websiterankerrs.tech');
  });
});

describe('resolveLinkBase precedence', () => {
  it('uses PUBLIC_API_URL over the internal API_URL, and a branded host over both', () => {
    const opts = { apiUrl: 'http://api:4000', publicApiUrl: 'https://api.websiterankerrs.tech' };
    expect(resolveLinkBase('a@x.com', opts)).toBe('https://api.websiterankerrs.tech');
    expect(resolveLinkBase('a@x.com', { ...opts, trackingHosts: { 'x.com': 'https://link.x.com' } })).toBe('https://link.x.com');
    expect(resolveLinkBase('a@x.com', { apiUrl: 'http://api:4000' })).toBe('http://api:4000');
  });
});

describe('isPublicLinkBase', () => {
  it('rejects addresses recipients cannot reach', () => {
    for (const base of ['http://api:4000', 'https://api:4000', 'http://api.websiterankerrs.tech', 'https://localhost', 'https://10.0.0.5', 'not a url']) {
      expect(isPublicLinkBase(base)).toBe(false);
    }
  });

  it('accepts public HTTPS hosts', () => {
    expect(isPublicLinkBase('https://api.websiterankerrs.tech')).toBe(true);
    expect(isPublicLinkBase('https://link.rankologic.com')).toBe(true);
  });
});

describe('linkAlignment', () => {
  it('flags links on a different registrable domain than the From address', () => {
    const result = linkAlignment('waleed@rankologic.com', 'https://api.websiterankerrs.tech');
    expect(result.aligned).toBe(false);
    expect(result.linkHost).toBe('api.websiterankerrs.tech');
    expect(result.linkDomain).toBe('websiterankerrs.tech');
  });

  it('accepts a subdomain of the sending domain', () => {
    expect(linkAlignment('waleed@rankologic.com', 'https://link.rankologic.com').aligned).toBe(true);
    expect(linkAlignment('waleed@websiterankerrs.tech', 'https://api.websiterankerrs.tech').aligned).toBe(true);
  });

  it('uses the last two labels as the registrable domain', () => {
    expect(registrableDomain('a.b.Example.COM.')).toBe('example.com');
  });
});

describe('buildCampaignMessage', () => {
  const base = { renderedBody: 'Hi there,\nShort note.', unsubscribeUrl: 'https://link.x.com/unsubscribe?token=a&b=1' };

  it('adds a visible opt-out to both parts', () => {
    const msg = buildCampaignMessage(base);
    expect(msg.text).toBe(`Hi there,\nShort note.\n\n${UNSUBSCRIBE_FOOTER_TEXT} ${base.unsubscribeUrl}`);
    expect(msg.html).toContain('Hi there,<br>Short note.');
    expect(msg.html).toContain('href="https://link.x.com/unsubscribe?token=a&amp;b=1"');
  });

  it('omits the tracking image when no pixel URL is given', () => {
    expect(buildCampaignMessage(base).html).not.toContain('<img');
    expect(buildCampaignMessage({ ...base, pixelUrl: null }).html).not.toContain('<img');
  });

  it('appends the tracking image to the HTML part only when tracking is on', () => {
    const msg = buildCampaignMessage({ ...base, pixelUrl: 'https://link.x.com/tracking/open.gif?t=abc' });
    expect(msg.html).toContain('<img src="https://link.x.com/tracking/open.gif?t=abc"');
    expect(msg.text).not.toContain('open.gif');
  });
});

describe('ehloNameFor', () => {
  it('defaults to the From domain instead of the container hostname', () => {
    expect(ehloNameFor({ fromEmail: 'waleed@Rankologic.com' })).toBe('rankologic.com');
  });

  it('prefers an explicit EHLO name', () => {
    expect(ehloNameFor({ fromEmail: 'a@b.com', ehloName: ' mail.b.com ' })).toBe('mail.b.com');
  });

  it('returns undefined when no FQDN is available', () => {
    expect(ehloNameFor({ fromEmail: 'localuser' })).toBeUndefined();
    expect(ehloNameFor({ fromEmail: 'a@localhost' })).toBeUndefined();
  });
});

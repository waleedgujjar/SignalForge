# Spam placement — root cause investigation (2026-11-24)

Symptom: after ~3 weeks of warmup, the "Test Before Lanuch" campaign (16 Nov, 12 Gmail
recipients) reached the inbox for 2 and spam for 10. Authentication was already fixed
(PR #12–#14), so this investigation looked past DNS.

## Evidence gathered

Live DNS (1.1.1.1 / 8.8.8.8, 2026-11-24):

| Check | rankologic.com | websiterankerrs.tech |
|---|---|---|
| SPF | `v=spf1 include:_spf.mail.hostinger.com ~all` — one record, 7/10 lookups | same |
| DKIM | `hostingermail-a` CNAME → valid 2048-bit key (`-b`/`-c` empty placeholders) | `hostingermail1` TXT + `hostingermail-a` valid |
| DMARC | `v=DMARC1; p=none` — **no `rua`** | `v=DMARC1; p=none` — **no `rua`** |
| MX | mx1/mx2.hostinger.com | mx1/mx2.hostinger.com |
| Spamhaus DBL / SURBL / URIBL | not listed | not listed |

Sending path: SignalForge (VPS 2.25.122.205, PTR `srv1906542.hstgr.cloud`) submits over
587 to `smtp.hostinger.com`; Hostinger relays via its own range and MailChannels
(`relay.mailchannels.net` is in Hostinger's SPF). VPS IP not listed on Spamhaus ZEN,
SpamCop, Barracuda, SORBS, PSBL (resolver sanity check against Spamhaus test entries passed).

Code + data:

- Warmup recipients: **3** consented inboxes (all Gmail), shared by both mailboxes.
  Round-robin with no per-recipient limit; ramp at 35/day (rankologic) + 30/day
  (websiterankerrs) → **~20 automated messages per inbox per day**.
- Warmup templates: 3 rotating bodies with subjects "Warmup check-in from …",
  "Mailbox warmup update — …", "Routine warmup ping".
- Warmup "success" = SMTP accepted (~97–100%). Nothing fed actual placement back.
- Campaign recipients = the same Gmail inboxes (3 are the warmup recipients), each
  already emailed 4–5 times by earlier test campaigns (3, 6, 16 Nov) with the same intro.
- `bootstrapCampaign` offset every lead from launch time: 12 emails scheduled within
  15:22–15:24 (16 Nov), 10 within 01:13–01:16 (24 Nov), despite "2–5 min between emails".
- Every campaign email carries an unsubscribe link + hidden 1×1 pixel on
  `env.API_URL`. Deployment docs set the VPS `API_URL=http://api:4000` (internal).
- nodemailer EHLO name unset → container id (non-FQDN) in the first `Received:` hop.

## Root-cause table

| Area | Status | Actual finding | Required fix |
|---|---|---|---|
| SPF | Pass | Single record, 7 lookups, Hostinger authorized | None |
| DKIM | Pass (DNS) / Unknown (signature) | Keys published and valid; signature alignment needs one received header | Confirm `dkim=pass header.d=rankologic.com` in a received message |
| DMARC | Pass (policy) / Fail (visibility) | `p=none`, no `rua` → zero aggregate reports | Add `rua=` (DNS, needs approval); keep `p=none` until reports confirm alignment |
| SMTP | Pass with caveat | Connects/authenticates; occasional "connection closed" blips; EHLO = container id | **Fixed:** EHLO = From domain |
| Domain reputation | Unknown (Gmail-private) | Not on public blocklists; Gmail's own reputation is not public | Google Postmaster Tools (needs DNS TXT verification) + placement tests |
| IP reputation | Unknown | Hostinger/MailChannels shared relays; exact relay IP needs a received header | Read `Received:` in one spammed message |
| Warmup | **Fail — primary cause** | 3 inboxes × ~20/day identical "warmup" mail, never engaged, sitting in spam → builds negative Gmail reputation for both domains; ramp ignores placement | **Fixed:** 2/day/recipient cap, ramp holds on saturated pool and on observed spam |
| Campaign configuration | **Fail** | Burst sending (all leads in one 2–5 min window); pixel always on | **Fixed:** cumulative spacing; per-campaign open-tracking toggle |
| Email content | Contributing | Generic cold intro, no personalization, identical text re-sent to the same people | Real, relevant content to real prospects; validation warns on repeat contact |
| Tracking domain | **Fail (suspected severe)** | Links on `api.websiterankerrs.tech` (≠ From domain) — or, if the VPS uses the documented value, `http://api:4000` (unreachable, invalid one-click unsubscribe) | **Fixed in code:** `PUBLIC_API_URL`, `TRACKING_HOSTS`, launch blocked on non-public links. Needs env + optional DNS |
| Lead quality | Contributing | Recipients are the sender's own/friends' inboxes, repeatedly emailed, never replying; suppression logic is correct | Validation warns on leads emailed in last 7 days |

## Conclusions

1. **Most likely root cause:** the warmup program generated *negative* reputation at
   Gmail. Hundreds of templated, unengaged "warmup" messages into three inboxes are,
   from Gmail's side, bulk mail nobody wants. The campaign tests then went to those
   same inboxes, where rankologic.com was most strongly conditioned toward spam.
2. **Contributing:** burst sending (all at once), link host on a different (and
   possibly unreachable) domain, hidden tracking pixel, non-FQDN EHLO, generic
   repeated content, young domains on shared relays.
3. **Confirmed:** auth DNS, blocklists, warmup volume/recipient math, burst scheduling,
   cross-domain link host, EHLO default.
4. **Suspected (needs one email header):** whether `API_URL` on the VPS is the internal
   address; DKIM signature alignment; which relay IP Gmail saw.

No change guarantees inbox placement. Reputation recovers from new, wanted, engaged
mail over weeks; the placement test workflow is how to measure it.

import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { prisma } from '@signalforge/database';
import { loadEnv } from '@signalforge/config';
import { placementTestService } from '@signalforge/deliverability';
import {
  buildCampaignMessage,
  buildTrackingPixelUrl,
  buildUnsubscribeUrl,
  createSmtpProvider,
  decryptSecret,
  isPublicLinkBase,
  leadToVariableContext,
  parseSpintax,
  parseTrackingHosts,
  resolveLinkBase,
  resolveVariables,
} from '@signalforge/email';
import {
  createPlacementTestSchema,
  placementCompareQuerySchema,
  placementTestListQuerySchema,
  reportPlacementResultSchema,
} from '@signalforge/validation';
import { getWorkspaceId, requireWorkspaceGuard } from '../plugins/auth.js';

/// Unsubscribe tokens in placement tests carry this campaign id; the
/// unsubscribe route treats them as a no-op (the seed is the user's own inbox).
export const PLACEMENT_TEST_CAMPAIGN_ID = 'placement-test';

/// Placement tests send real mail from the mailbox. Cap them per mailbox per
/// day so the feature can only be used for testing, not as a sending path.
const MAX_TEST_SENDS_PER_MAILBOX_PER_DAY = 30;

function handleError(error: unknown, reply: FastifyReply) {
  if (error instanceof Error) {
    if (/not found/i.test(error.message)) return reply.status(404).send({ error: error.message });
    return reply.status(400).send({ error: error.message });
  }
  return reply.status(500).send({ error: 'Internal server error' });
}

function render(template: string, seedEmail: string): string {
  const vars = resolveVariables(template, leadToVariableContext({ email: seedEmail }));
  return parseSpintax(vars.text).text;
}

export const placementTestRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', requireWorkspaceGuard().preHandler);

  app.get('/', async (request, reply) => {
    try {
      const query = placementTestListQuerySchema.parse(request.query ?? {});
      return { tests: await placementTestService.list(getWorkspaceId(request), query) };
    } catch (error) {
      return handleError(error, reply);
    }
  });

  app.get('/compare', async (request, reply) => {
    try {
      const { days } = placementCompareQuerySchema.parse(request.query ?? {});
      return {
        mailboxes: await placementTestService.compare(getWorkspaceId(request), days),
        days,
        note: 'Folders are reported by the seed owner. Opens and SMTP acceptance are not used to infer placement.',
      };
    } catch (error) {
      return handleError(error, reply);
    }
  });

  app.get<{ Params: { testId: string } }>('/:testId', async (request, reply) => {
    try {
      return await placementTestService.get(getWorkspaceId(request), request.params.testId);
    } catch (error) {
      return handleError(error, reply);
    }
  });

  app.post('/', async (request, reply) => {
    try {
      const body = createPlacementTestSchema.parse(request.body ?? {});
      const workspaceId = getWorkspaceId(request);
      const env = loadEnv();

      const mailbox = await prisma.mailbox.findFirst({
        where: { id: body.mailboxId, workspaceId },
        include: { credential: true },
      });
      if (!mailbox) return reply.status(404).send({ error: 'Mailbox not found' });
      if (mailbox.status !== 'ACTIVE') {
        return reply.status(400).send({ error: `Mailbox is ${mailbox.status}; only active mailboxes can run placement tests.` });
      }
      if (!mailbox.credential || !mailbox.smtpHost || !mailbox.smtpPort) {
        return reply.status(400).send({ error: 'Mailbox SMTP settings are incomplete.' });
      }

      // Content: explicit subject/body, or the campaign's first enabled email.
      let subjectTemplate = body.subject?.trim() ?? '';
      let bodyTemplate = body.body?.trim() ?? '';
      let trackOpens = body.trackOpens ?? false;
      if (body.campaignId) {
        const campaign = await prisma.campaign.findFirst({
          where: { id: body.campaignId, workspaceId },
          include: { steps: { where: { enabled: true }, orderBy: { order: 'asc' }, take: 1 } },
        });
        if (!campaign) return reply.status(404).send({ error: 'Campaign not found' });
        const step = campaign.steps[0];
        if (!subjectTemplate || !bodyTemplate) {
          if (!step) return reply.status(400).send({ error: 'The campaign has no enabled email step.' });
          subjectTemplate = subjectTemplate || step.subjectTemplate;
          bodyTemplate = bodyTemplate || step.bodyTemplate;
        }
        // Mirror the campaign's real tracking setting unless the caller set one.
        if (body.trackOpens === undefined) trackOpens = campaign.trackOpens;
      }
      if (!subjectTemplate || !bodyTemplate) {
        return reply.status(400).send({ error: 'Provide a subject and body, or pick a campaign with an email step.' });
      }

      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const sentToday = await prisma.inboxPlacementResult.count({
        where: { test: { mailboxId: mailbox.id }, sentAt: { gte: startOfDay } },
      });
      if (sentToday + body.seedEmails.length > MAX_TEST_SENDS_PER_MAILBOX_PER_DAY) {
        return reply.status(429).send({
          error: `Placement tests are limited to ${MAX_TEST_SENDS_PER_MAILBOX_PER_DAY} sends per mailbox per day (${sentToday} used).`,
        });
      }

      const provider = createSmtpProvider({
        host: mailbox.smtpHost,
        port: mailbox.smtpPort,
        username: mailbox.smtpUsername ?? mailbox.emailAddress,
        password: decryptSecret(mailbox.credential.encryptedPayload, env.ENCRYPTION_KEY),
        encryption: mailbox.encryptionType,
        fromEmail: mailbox.emailAddress,
        fromName: mailbox.fromName,
      });
      // Same link host, footer, unsubscribe header and (optional) pixel as a
      // real campaign send, so the test measures what recipients would get.
      const linkBase = resolveLinkBase(mailbox.emailAddress, {
        apiUrl: env.API_URL,
        publicApiUrl: env.PUBLIC_API_URL,
        trackingHosts: parseTrackingHosts(env.TRACKING_HOSTS),
      });
      if (!isPublicLinkBase(linkBase)) {
        return reply.status(400).send({
          error: `Email links would point to ${linkBase}, which recipients cannot open. Set PUBLIC_API_URL (or TRACKING_HOSTS) on the server first.`,
        });
      }

      const test = await placementTestService.createAndSend(
        {
          workspaceId,
          mailboxId: mailbox.id,
          campaignId: body.campaignId ?? null,
          fromEmail: mailbox.emailAddress,
          subject: subjectTemplate,
          body: bodyTemplate,
          trackOpens,
          seedEmails: body.seedEmails,
        },
        async ({ resultId, to }) => {
          const unsubscribeUrl = buildUnsubscribeUrl(linkBase, PLACEMENT_TEST_CAMPAIGN_ID, resultId, env.SESSION_SECRET);
          const pixelUrl = trackOpens ? buildTrackingPixelUrl(linkBase, randomUUID(), env.SESSION_SECRET) : null;
          const message = buildCampaignMessage({ renderedBody: render(bodyTemplate, to), unsubscribeUrl, pixelUrl });
          const sent = await provider.send({
            to,
            subject: render(subjectTemplate, to),
            body: message.text,
            html: message.html,
            listUnsubscribeUrl: unsubscribeUrl,
          });
          return { messageId: sent.messageId };
        },
      );
      return reply.status(201).send(test);
    } catch (error) {
      return handleError(error, reply);
    }
  });

  app.patch<{ Params: { testId: string; resultId: string } }>('/:testId/results/:resultId', async (request, reply) => {
    try {
      const body = reportPlacementResultSchema.parse(request.body ?? {});
      return await placementTestService.report(
        getWorkspaceId(request),
        request.params.testId,
        request.params.resultId,
        body.observedFolder,
        body.note,
      );
    } catch (error) {
      return handleError(error, reply);
    }
  });
};

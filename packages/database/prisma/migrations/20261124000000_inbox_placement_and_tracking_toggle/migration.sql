-- CreateEnum
CREATE TYPE "PlacementFolder" AS ENUM ('UNREPORTED', 'PRIMARY', 'INBOX', 'PROMOTIONS', 'UPDATES', 'SPAM', 'NOT_RECEIVED', 'OTHER');

-- CreateEnum
CREATE TYPE "PlacementSendStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterEnum
ALTER TYPE "DeliverabilityAlertType" ADD VALUE 'DOMAIN_BLOCKLISTED';

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "trackOpens" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "InboxPlacementTest" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "campaignId" TEXT,
    "fromEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "trackOpens" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboxPlacementTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxPlacementResult" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "seedEmail" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "sendStatus" "PlacementSendStatus" NOT NULL DEFAULT 'PENDING',
    "sendError" TEXT,
    "messageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "observedFolder" "PlacementFolder" NOT NULL DEFAULT 'UNREPORTED',
    "reportedAt" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "InboxPlacementResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InboxPlacementTest_workspaceId_createdAt_idx" ON "InboxPlacementTest"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "InboxPlacementTest_mailboxId_createdAt_idx" ON "InboxPlacementTest"("mailboxId", "createdAt");

-- CreateIndex
CREATE INDEX "InboxPlacementResult_testId_idx" ON "InboxPlacementResult"("testId");

-- AddForeignKey
ALTER TABLE "InboxPlacementTest" ADD CONSTRAINT "InboxPlacementTest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxPlacementTest" ADD CONSTRAINT "InboxPlacementTest_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxPlacementTest" ADD CONSTRAINT "InboxPlacementTest_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxPlacementResult" ADD CONSTRAINT "InboxPlacementResult_testId_fkey" FOREIGN KEY ("testId") REFERENCES "InboxPlacementTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

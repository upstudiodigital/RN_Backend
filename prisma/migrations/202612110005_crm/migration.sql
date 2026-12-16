-- CreateEnum
CREATE TYPE "OpportunityStage" AS ENUM ('NEW', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "CrmInterest" AS ENUM ('EARTHWORK', 'PAVING', 'DRAINAGE', 'PAVERS', 'SLABS', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('WHATSAPP', 'INDICATION', 'SITE', 'INSTAGRAM', 'PHONE', 'OTHER');

-- CreateEnum
CREATE TYPE "ActivityKind" AS ENUM ('CALL', 'WHATSAPP', 'VISIT', 'EMAIL', 'TASK');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('OPEN', 'DONE', 'CANCELED');

-- CreateTable
CREATE TABLE "opportunities" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "stage" "OpportunityStage" NOT NULL DEFAULT 'NEW',
    "interest" "CrmInterest" NOT NULL,
    "source" "LeadSource" NOT NULL,
    "partyId" UUID,
    "customerName" VARCHAR(160),
    "ownerId" UUID NOT NULL,
    "ownerName" VARCHAR(160) NOT NULL,
    "contactName" VARCHAR(160),
    "email" VARCHAR(254),
    "phone" VARCHAR(15),
    "estimatedAmount" DECIMAL(14,2),
    "notes" VARCHAR(2000),
    "lostReason" VARCHAR(500),
    "closedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "opportunities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_activities" (
    "id" UUID NOT NULL,
    "opportunityId" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "kind" "ActivityKind" NOT NULL,
    "dueDate" DATE NOT NULL,
    "ownerId" UUID NOT NULL,
    "ownerName" VARCHAR(160) NOT NULL,
    "status" "ActivityStatus" NOT NULL DEFAULT 'OPEN',
    "notes" VARCHAR(2000),
    "completedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "crm_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_events" (
    "id" UUID NOT NULL,
    "opportunityId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(160) NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "fields" TEXT[],
    "fromStage" "OpportunityStage",
    "toStage" "OpportunityStage",
    "note" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "opportunities_stage_updatedAt_idx" ON "opportunities"("stage", "updatedAt");

-- CreateIndex
CREATE INDEX "opportunities_ownerId_stage_idx" ON "opportunities"("ownerId", "stage");

-- CreateIndex
CREATE INDEX "opportunities_partyId_idx" ON "opportunities"("partyId");

-- CreateIndex
CREATE INDEX "crm_activities_opportunityId_dueDate_idx" ON "crm_activities"("opportunityId", "dueDate");

-- CreateIndex
CREATE INDEX "crm_activities_status_dueDate_idx" ON "crm_activities"("status", "dueDate");

-- CreateIndex
CREATE INDEX "crm_events_opportunityId_createdAt_idx" ON "crm_events"("opportunityId", "createdAt");

-- AddForeignKey
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_activities" ADD CONSTRAINT "crm_activities_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_events" ADD CONSTRAINT "crm_events_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

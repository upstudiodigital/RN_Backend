-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'REVIEW', 'APPROVED', 'SENT', 'ACCEPTED', 'REJECTED', 'CANCELED');

-- CreateTable
CREATE TABLE "commercial_items" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "unit" VARCHAR(10) NOT NULL,
    "price" DECIMAL(14,2) NOT NULL,
    "cost" DECIMAL(14,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "commercial_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commercial_item_events" (
    "id" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(160) NOT NULL,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commercial_item_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotations" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "partyId" UUID NOT NULL,
    "customerName" VARCHAR(160) NOT NULL,
    "opportunityId" UUID,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_revisions" (
    "id" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "totalCost" DECIMAL(14,2) NOT NULL,
    "validUntil" DATE NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(160) NOT NULL,
    "approvedBy" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_events" (
    "id" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(160) NOT NULL,
    "action" VARCHAR(40) NOT NULL,
    "revision" INTEGER NOT NULL,
    "note" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "commercial_items_active_name_idx" ON "commercial_items"("active", "name");

-- CreateIndex
CREATE INDEX "commercial_item_events_itemId_createdAt_idx" ON "commercial_item_events"("itemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "quotations_number_key" ON "quotations"("number");

-- CreateIndex
CREATE INDEX "quotations_status_updatedAt_idx" ON "quotations"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "quotations_opportunityId_idx" ON "quotations"("opportunityId");

-- CreateIndex
CREATE UNIQUE INDEX "quote_revisions_quotationId_revision_key" ON "quote_revisions"("quotationId", "revision");

-- CreateIndex
CREATE INDEX "quote_events_quotationId_createdAt_idx" ON "quote_events"("quotationId", "createdAt");

-- AddForeignKey
ALTER TABLE "commercial_item_events" ADD CONSTRAINT "commercial_item_events_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "commercial_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotations" ADD CONSTRAINT "quotations_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "opportunities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_revisions" ADD CONSTRAINT "quote_revisions_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_events" ADD CONSTRAINT "quote_events_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

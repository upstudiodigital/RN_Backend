-- CreateEnum
CREATE TYPE "PersonType" AS ENUM ('INDIVIDUAL', 'COMPANY');

-- CreateTable
CREATE TABLE "parties" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "tradeName" VARCHAR(160),
    "personType" "PersonType" NOT NULL,
    "document" VARCHAR(14),
    "customer" BOOLEAN NOT NULL,
    "supplier" BOOLEAN NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "contactName" VARCHAR(160),
    "email" VARCHAR(254),
    "phone" VARCHAR(15),
    "postalCode" VARCHAR(8),
    "street" VARCHAR(160),
    "number" VARCHAR(30),
    "complement" VARCHAR(100),
    "district" VARCHAR(100),
    "city" VARCHAR(100),
    "state" VARCHAR(2),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "party_events" (
    "id" UUID NOT NULL,
    "partyId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "actorName" VARCHAR(160) NOT NULL,
    "action" VARCHAR(30) NOT NULL,
    "fields" TEXT[],
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "party_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "parties_document_key" ON "parties"("document");

-- CreateIndex
CREATE INDEX "parties_active_createdAt_idx" ON "parties"("active", "createdAt");

-- CreateIndex
CREATE INDEX "party_events_partyId_createdAt_idx" ON "party_events"("partyId", "createdAt");

-- AddForeignKey
ALTER TABLE "party_events" ADD CONSTRAINT "party_events_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Regra de domínio também protegida no banco.
ALTER TABLE "parties" ADD CONSTRAINT "parties_relationship_required" CHECK ("customer" OR "supplier");

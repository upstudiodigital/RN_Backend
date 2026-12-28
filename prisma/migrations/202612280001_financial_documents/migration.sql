CREATE TYPE "FinancialRecordKind" AS ENUM ('contract','procurement','invoice');
CREATE TYPE "FinancialRecordStatus" AS ENUM ('draft','active','completed','canceled');
CREATE TYPE "FinancialAttachmentKind" AS ENUM ('quotation','contract','procurement','invoice','other');
CREATE TABLE "financial_records" (
"id" UUID PRIMARY KEY, "kind" "FinancialRecordKind" NOT NULL, "status" "FinancialRecordStatus" NOT NULL DEFAULT 'draft', "title" TEXT NOT NULL, "reference" TEXT, "counterparty" TEXT, "amount" DECIMAL(15,2), "issueDate" DATE, "dueDate" DATE, "notes" TEXT NOT NULL DEFAULT '', "quotationId" UUID REFERENCES "quotations"("id") ON DELETE SET NULL, "sourceRevision" INTEGER, "originKey" TEXT UNIQUE, "content" JSONB, "documentText" TEXT, "version" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
CONSTRAINT "financial_amount_nonnegative" CHECK ("amount" IS NULL OR "amount">=0));
CREATE INDEX "financial_records_kind_createdAt_idx" ON "financial_records"("kind","createdAt");
CREATE TABLE "financial_attachments" (
"id" UUID PRIMARY KEY, "quotationId" UUID REFERENCES "quotations"("id") ON DELETE CASCADE, "recordId" UUID REFERENCES "financial_records"("id") ON DELETE CASCADE, "kind" "FinancialAttachmentKind" NOT NULL DEFAULT 'other', "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "size" INTEGER NOT NULL, "bytes" BYTEA NOT NULL, "signed" BOOLEAN NOT NULL DEFAULT false, "actorId" UUID NOT NULL, "actorName" TEXT NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "financial_attachment_owner" CHECK (("quotationId" IS NOT NULL)::int + ("recordId" IS NOT NULL)::int = 1),
CONSTRAINT "financial_attachment_size" CHECK ("size">0 AND "size"<=10485760 AND octet_length("bytes")="size"));
CREATE INDEX "financial_attachments_quotationId_createdAt_idx" ON "financial_attachments"("quotationId","createdAt");
CREATE INDEX "financial_attachments_recordId_createdAt_idx" ON "financial_attachments"("recordId","createdAt");

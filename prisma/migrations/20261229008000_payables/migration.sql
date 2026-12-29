ALTER TYPE "FinancialRecordKind" ADD VALUE 'payable';
ALTER TYPE "FinancialRecordStatus" ADD VALUE 'pending';
ALTER TYPE "FinancialRecordStatus" ADD VALUE 'paid';
ALTER TYPE "FinancialRecordStatus" ADD VALUE 'scheduled';
ALTER TABLE "financial_records" ADD COLUMN "paidDate" DATE, ADD COLUMN "archivedAt" TIMESTAMPTZ(3);
CREATE INDEX "financial_records_kind_archivedAt_dueDate_idx" ON "financial_records"("kind","archivedAt","dueDate");

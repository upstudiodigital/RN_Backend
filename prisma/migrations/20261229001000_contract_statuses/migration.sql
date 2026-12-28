ALTER TYPE "FinancialRecordStatus" ADD VALUE IF NOT EXISTS 'review';
ALTER TYPE "FinancialRecordStatus" ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE "FinancialRecordStatus" ADD VALUE IF NOT EXISTS 'signed';
UPDATE "financial_records" SET "status" = 'active' WHERE "kind" = 'contract' AND "status" = 'draft';

BEGIN;
ALTER TABLE "financial_records" ADD COLUMN "signatureDate" DATE, ADD COLUMN "receivedAmount" DECIMAL(15,2);
ALTER TABLE "financial_records" ADD CONSTRAINT "financial_receipt_amount" CHECK ("receivedAmount" IS NULL OR ("amount" IS NOT NULL AND "receivedAmount" BETWEEN 0 AND "amount"));
CREATE INDEX "financial_records_kind_status_signatureDate_idx" ON "financial_records"("kind","status","signatureDate");
COMMIT;

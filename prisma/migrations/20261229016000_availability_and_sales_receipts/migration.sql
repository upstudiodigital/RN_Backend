BEGIN;
ALTER TABLE "users" ADD COLUMN "operationalAvailable" BOOLEAN NOT NULL DEFAULT true,
 ADD COLUMN "operationalReason" VARCHAR(200);
CREATE TABLE "sales_receipts" (
 "id" UUID PRIMARY KEY,
 "recordId" UUID NOT NULL REFERENCES "financial_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "paidOn" DATE NOT NULL,
 "method" VARCHAR(20) NOT NULL,
 "amount" DECIMAL(15,2) NOT NULL CHECK ("amount" > 0),
 "fee" DECIMAL(15,2) NOT NULL DEFAULT 0 CHECK ("fee" >= 0 AND "fee" <= "amount")
);
CREATE INDEX "sales_receipts_paidOn_idx" ON "sales_receipts"("paidOn");
CREATE INDEX "sales_receipts_recordId_idx" ON "sales_receipts"("recordId");
COMMIT;

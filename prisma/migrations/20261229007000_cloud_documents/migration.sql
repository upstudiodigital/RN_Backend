BEGIN;
ALTER TABLE "financial_attachments"
  ADD COLUMN "serviceOrderId" UUID,
  ADD COLUMN "cloudAssetId" TEXT,
  ADD COLUMN "cloudPublicId" TEXT,
  ADD COLUMN "cloudUrl" TEXT,
  ALTER COLUMN "bytes" DROP NOT NULL,
  DROP CONSTRAINT "financial_attachment_owner",
  DROP CONSTRAINT "financial_attachment_size";
ALTER TABLE "financial_attachments"
  ADD CONSTRAINT "financial_attachments_serviceOrderId_fkey" FOREIGN KEY ("serviceOrderId") REFERENCES "service_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "financial_attachment_owner" CHECK (num_nonnulls("quotationId", "recordId", "serviceOrderId") = 1),
  ADD CONSTRAINT "financial_attachment_size" CHECK (
    "size" BETWEEN 1 AND 10485760 AND (
      ("bytes" IS NOT NULL AND octet_length("bytes") = "size" AND num_nonnulls("cloudAssetId", "cloudPublicId", "cloudUrl") = 0) OR
      ("bytes" IS NULL AND num_nonnulls("cloudAssetId", "cloudPublicId", "cloudUrl") = 3)
    )
  );
CREATE INDEX "financial_attachments_serviceOrderId_createdAt_idx" ON "financial_attachments"("serviceOrderId","createdAt");
COMMIT;

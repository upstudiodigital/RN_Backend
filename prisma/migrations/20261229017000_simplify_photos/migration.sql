BEGIN;
ALTER TABLE "users" DROP COLUMN "photoSize", DROP COLUMN "photoMimeType",
  DROP COLUMN "wallpaperSize", DROP COLUMN "wallpaperMimeType";
ALTER TABLE "inventory_photos" DROP COLUMN "size", DROP COLUMN "mimeType";
COMMIT;

BEGIN;
ALTER TABLE "financial_attachments" DROP CONSTRAINT "financial_attachment_size",
  DROP COLUMN "size", DROP COLUMN "mimeType";
ALTER TABLE "financial_attachments" ADD CONSTRAINT "financial_attachment_storage" CHECK (
  ("bytes" IS NOT NULL AND octet_length("bytes") BETWEEN 1 AND 10485760 AND num_nonnulls("cloudAssetId", "cloudPublicId", "cloudUrl") = 0) OR
  ("bytes" IS NULL AND num_nonnulls("cloudAssetId", "cloudPublicId", "cloudUrl") = 3)
);
COMMIT;

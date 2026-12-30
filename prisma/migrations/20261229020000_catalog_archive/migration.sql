ALTER TABLE "parties" ADD COLUMN "archivedAt" TIMESTAMPTZ(3);
ALTER TABLE "inventory_assets" ADD COLUMN "archivedAt" TIMESTAMPTZ(3);
ALTER TABLE "commercial_items" ADD COLUMN "archivedAt" TIMESTAMPTZ(3);

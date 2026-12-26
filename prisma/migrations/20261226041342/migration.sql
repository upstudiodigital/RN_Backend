/*
  Warnings:

  - Changed the type of `kind` on the `inventory_assets` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Changed the type of `fuelType` on the `inventory_assets` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- DropForeignKey
ALTER TABLE "inventory_asset_events" DROP CONSTRAINT "inventory_asset_events_assetId_fkey";

-- AlterTable
ALTER TABLE "inventory_asset_events" ALTER COLUMN "actorName" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "inventory_assets" ALTER COLUMN "name" SET DATA TYPE TEXT,
ALTER COLUMN "identifier" SET DATA TYPE TEXT,
DROP COLUMN "kind",
ADD COLUMN     "kind" TEXT NOT NULL,
DROP COLUMN "fuelType",
ADD COLUMN     "fuelType" TEXT NOT NULL,
ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "inventory_assets_kind_available_name_idx" ON "inventory_assets"("kind", "available", "name");

-- AddForeignKey
ALTER TABLE "inventory_asset_events" ADD CONSTRAINT "inventory_asset_events_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "inventory_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

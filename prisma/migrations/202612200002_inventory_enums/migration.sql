CREATE TYPE "InventoryAssetKind" AS ENUM ('vehicle', 'machine', 'equipment');
CREATE TYPE "InventoryFuelType" AS ENUM ('diesel', 'gasoline', 'none');
ALTER TABLE "inventory_assets" DROP CONSTRAINT "inventory_asset_kind", DROP CONSTRAINT "inventory_asset_fuel";
ALTER TABLE "inventory_assets" ALTER COLUMN "kind" TYPE "InventoryAssetKind" USING "kind"::"InventoryAssetKind";
ALTER TABLE "inventory_assets" ALTER COLUMN "fuelType" TYPE "InventoryFuelType" USING "fuelType"::"InventoryFuelType";

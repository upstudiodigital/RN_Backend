CREATE TABLE "inventory_assets" (
"id" UUID PRIMARY KEY, "name" VARCHAR(160) NOT NULL, "identifier" VARCHAR(80), "kind" VARCHAR(20) NOT NULL,
"fuelType" VARCHAR(20) NOT NULL, "hoursPerLiter" DECIMAL(15,3), "metersPerLiter" DECIMAL(15,3), "hourlyRate" DECIMAL(15,2),
"available" BOOLEAN NOT NULL DEFAULT TRUE, "version" INTEGER NOT NULL DEFAULT 0,
"createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "inventory_asset_kind" CHECK ("kind" IN ('vehicle','machine','equipment')),
CONSTRAINT "inventory_asset_fuel" CHECK ("fuelType" IN ('diesel','gasoline','none')),
CONSTRAINT "inventory_asset_rates" CHECK (("hourlyRate" IS NULL OR "hourlyRate" >= 0) AND ("hoursPerLiter" IS NULL OR "hoursPerLiter" > 0) AND ("metersPerLiter" IS NULL OR "metersPerLiter" > 0)));
CREATE INDEX "inventory_assets_kind_available_name_idx" ON "inventory_assets"("kind", "available", "name");
CREATE TABLE "inventory_asset_events" ("id" UUID PRIMARY KEY, "assetId" UUID NOT NULL REFERENCES "inventory_assets"("id") ON DELETE RESTRICT,
"actorId" UUID NOT NULL, "actorName" VARCHAR(160) NOT NULL, "version" INTEGER NOT NULL, "snapshot" JSONB NOT NULL,
"createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "inventory_asset_events_assetId_createdAt_idx" ON "inventory_asset_events"("assetId", "createdAt");

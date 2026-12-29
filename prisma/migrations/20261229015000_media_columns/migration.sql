BEGIN;
ALTER TABLE "users" ADD COLUMN "photoUrl" TEXT, ADD COLUMN "photoId" TEXT,
  ADD COLUMN "photoPublicId" TEXT, ADD COLUMN "photoSize" INTEGER, ADD COLUMN "photoMimeType" TEXT;
UPDATE "users" SET
  "photoUrl" = "profilePhoto"->>'cloudUrl',
  "photoId" = "profilePhoto"->>'cloudAssetId',
  "photoPublicId" = "profilePhoto"->>'cloudPublicId',
  "photoSize" = ("profilePhoto"->>'size')::integer,
  "photoMimeType" = "profilePhoto"->>'mimeType'
WHERE "profilePhoto" IS NOT NULL;
ALTER TABLE "users" DROP COLUMN "profilePhoto";
COMMIT;
BEGIN;
ALTER TABLE "users" ADD COLUMN "wallpaperUrl" TEXT, ADD COLUMN "wallpaperId" TEXT,
  ADD COLUMN "wallpaperPublicId" TEXT, ADD COLUMN "wallpaperSize" INTEGER, ADD COLUMN "wallpaperMimeType" TEXT;
UPDATE "users" SET "wallpaperUrl"="wallpaperPhoto"->>'cloudUrl', "wallpaperId"="wallpaperPhoto"->>'cloudAssetId',
  "wallpaperPublicId"="wallpaperPhoto"->>'cloudPublicId', "wallpaperSize"=("wallpaperPhoto"->>'size')::integer,
  "wallpaperMimeType"="wallpaperPhoto"->>'mimeType' WHERE "wallpaperPhoto" IS NOT NULL;
ALTER TABLE "users" DROP COLUMN "wallpaperPhoto";
CREATE TABLE "inventory_photos" (
  "assetId" UUID NOT NULL REFERENCES "inventory_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "slot" INTEGER NOT NULL CHECK ("slot" BETWEEN 0 AND 4),
  "photoUrl" TEXT NOT NULL, "photoId" TEXT NOT NULL, "photoPublicId" TEXT NOT NULL,
  "size" INTEGER NOT NULL, "mimeType" TEXT NOT NULL,
  PRIMARY KEY ("assetId", "slot")
);
INSERT INTO "inventory_photos" ("assetId","slot","photoUrl","photoId","photoPublicId","size","mimeType")
SELECT asset.id, (position - 1)::integer, item->>'cloudUrl', item->>'cloudAssetId', item->>'cloudPublicId',
  (item->>'size')::integer, item->>'mimeType'
FROM "inventory_assets" AS asset CROSS JOIN LATERAL jsonb_array_elements(asset.photos) WITH ORDINALITY AS photo(item, position);
ALTER TABLE "inventory_assets" DROP COLUMN "photos";
COMMIT;

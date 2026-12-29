ALTER TABLE "inventory_assets" ADD COLUMN "photos" JSONB, ADD CONSTRAINT "inventory_photo_set" CHECK ("photos" IS NULL OR (jsonb_typeof("photos") = 'array' AND jsonb_array_length("photos") = 5));

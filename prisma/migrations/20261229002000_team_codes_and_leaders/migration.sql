BEGIN;
ALTER TABLE "teams" ADD COLUMN "code" VARCHAR(5), ADD COLUMN "createdAt" TIMESTAMPTZ(3);
ALTER TABLE "teams" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY id) AS number FROM teams
)
UPDATE teams SET code = CASE WHEN numbered.number <= 9999 THEN '#' || lpad(numbered.number::text, 4, '0') END
FROM numbered WHERE teams.id = numbered.id;
ALTER TABLE "teams" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "teams" ADD CONSTRAINT "teams_code_format" CHECK ("code" ~ '^#[0-9]{4}$');
CREATE UNIQUE INDEX "teams_code_key" ON "teams"("code");
ALTER TABLE "team_members" ADD COLUMN "leader" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;
COMMIT;

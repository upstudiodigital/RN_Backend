BEGIN;
ALTER TABLE "financial_records" ADD COLUMN "teamId" UUID;
ALTER TABLE "financial_records" ADD CONSTRAINT "financial_records_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "financial_records_teamId_idx" ON "financial_records"("teamId");

CREATE TABLE "equipment_reservations" (
  "recordId" UUID NOT NULL,
  "assetId" UUID NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  CONSTRAINT "equipment_reservations_pkey" PRIMARY KEY ("recordId", "assetId"),
  CONSTRAINT "equipment_reservations_dates_check" CHECK ("startDate" <= "endDate"),
  CONSTRAINT "equipment_reservations_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "financial_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "equipment_reservations_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "inventory_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "equipment_reservations_assetId_startDate_endDate_idx" ON "equipment_reservations"("assetId", "startDate", "endDate");
COMMIT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "audit_events" ADD COLUMN     "details" JSONB,
ADD COLUMN     "targetUserId" UUID;

-- CreateIndex
CREATE INDEX "audit_events_targetUserId_createdAt_idx" ON "audit_events"("targetUserId", "createdAt");

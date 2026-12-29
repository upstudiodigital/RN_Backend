BEGIN;
CREATE TABLE "service_orders" (
  "id" UUID NOT NULL,
  "number" VARCHAR(80) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT NOT NULL,
  "status" VARCHAR(20) NOT NULL CHECK ("status" IN ('open','in_progress','completed','canceled')),
  "openedDate" DATE NOT NULL,
  "dueDate" DATE CHECK ("dueDate" >= "openedDate"),
  "notes" TEXT NOT NULL,
  "originId" UUID NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "archivedAt" TIMESTAMPTZ(3),
  CONSTRAINT "service_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_orders_originId_fkey" FOREIGN KEY ("originId") REFERENCES "financial_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "service_orders_number_key" ON "service_orders"("number");
CREATE INDEX "service_orders_archivedAt_status_dueDate_idx" ON "service_orders"("archivedAt","status","dueDate");
CREATE INDEX "service_orders_originId_idx" ON "service_orders"("originId");
CREATE TABLE "service_order_assignees" (
  "orderId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  CONSTRAINT "service_order_assignees_pkey" PRIMARY KEY ("orderId","userId"),
  CONSTRAINT "service_order_assignees_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "service_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "service_order_assignees_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "service_order_assignees_userId_idx" ON "service_order_assignees"("userId");
COMMIT;

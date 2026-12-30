-- DropForeignKey
ALTER TABLE "service_order_equipment" DROP CONSTRAINT "service_order_equipment_assetId_fkey";

-- DropForeignKey
ALTER TABLE "service_order_equipment" DROP CONSTRAINT "service_order_equipment_orderId_fkey";

-- DropForeignKey
ALTER TABLE "service_orders" DROP CONSTRAINT "service_orders_teamId_fkey";

-- AddForeignKey
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_order_equipment" ADD CONSTRAINT "service_order_equipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "service_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_order_equipment" ADD CONSTRAINT "service_order_equipment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "inventory_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

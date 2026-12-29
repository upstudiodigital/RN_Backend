import { CloudinaryDocuments } from "../../shared/infrastructure/cloudinary-documents";
import { InventoryPhotos } from "./infrastructure/inventory-photos";
import { InventoryPhotosController } from "./presentation/inventory-photos.controller";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../shared/infrastructure/database.module";
import {
  INVENTORY_REPOSITORY,
  type InventoryRepository,
} from "./application/inventory.repository";
import { ManageInventory } from "./application/manage-inventory";
import { PrismaInventoryRepository } from "./infrastructure/prisma-inventory.repository";
import { InventoryController } from "./presentation/inventory.controller";
import { INVENTORY_DIRECTORY } from "./inventory.contract";

@Module({
  imports: [DatabaseModule],
  controllers: [InventoryController, InventoryPhotosController],
  providers: [
    CloudinaryDocuments,
    InventoryPhotos,
    { provide: INVENTORY_REPOSITORY, useClass: PrismaInventoryRepository },
    { provide: INVENTORY_DIRECTORY, useExisting: INVENTORY_REPOSITORY },
    {
      provide: ManageInventory,
      inject: [INVENTORY_REPOSITORY],
      useFactory: (repo: InventoryRepository) => new ManageInventory(repo),
    },
  ],
  exports: [INVENTORY_DIRECTORY],
})
export class InventoryModule {}

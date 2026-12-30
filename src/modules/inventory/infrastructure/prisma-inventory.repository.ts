import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type { InventoryAsset, Prisma } from "../../../generated/prisma/client";
import {
  InventoryError,
  type Asset,
  type AssetInput,
} from "../domain/inventory";
import type { InventoryRepository } from "../application/inventory.repository";
const map = ({
  _count,
  ...row
}: InventoryAsset & { _count?: { photos: number } }): Asset => ({
  ...row,
  photoCount: _count?.photos ?? 0,
  kind: row.kind as Asset["kind"],
  fuelType: row.fuelType as Asset["fuelType"],
  hoursPerLiter: row.hoursPerLiter?.toFixed(3) ?? null,
  metersPerLiter: row.metersPerLiter?.toFixed(3) ?? null,
  hourlyRate: row.hourlyRate?.toFixed(2) ?? null,
});

@Injectable()
export class PrismaInventoryRepository implements InventoryRepository {
  constructor(@Inject(PrismaService) private prisma: PrismaService) {}
  async list(page: number, search: string, category: string) {
    const db = this.prisma.getClient();
    const where: Prisma.InventoryAssetWhereInput = { archivedAt: null,
      ...(category === "equipment"
        ? { kind: "equipment" }
        : category === "fleet"
          ? { kind: { in: ["vehicle", "machine"] } }
          : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              {
                identifier: { contains: search, mode: "insensitive" as const },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await db.$transaction([
      db.inventoryAsset.findMany({
        where,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        include: { _count: { select: { photos: true } } },
        take: 10,
        skip: (page - 1) * 10,
      }),
      db.inventoryAsset.count({ where }),
    ]);
    return { items: rows.map(map), total };
  }
  async options() {
    return (
      await this.prisma.getClient().inventoryAsset.findMany({
        where: { available: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      })
    ).map(map);
  }
  async find(ids: string[]) {
    return (
      await this.prisma
        .getClient()
        .inventoryAsset.findMany({ where: { id: { in: ids } } })
    ).map(map);
  }
  async save(
    id: string | null,
    version: number,
    input: AssetInput,
    actor: { id: string; name: string },
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      let row: InventoryAsset;
      if (id) {
        if (input.kind === "equipment") {
          const current = await db.inventoryAsset.findUnique({
            where: { id },
            select: { kind: true, _count: { select: { photos: true } } },
          });
          if (
            current &&
            current.kind !== "equipment" &&
            !current._count.photos
          ) {
            throw new InventoryError(
              "INVALID",
              "Inclua cinco fotografias para cadastrar o equipamento.",
            );
          }
        }
        const changed = await db.inventoryAsset.updateMany({
          where: { id, version, archivedAt: null },
          data: { ...input, version: { increment: 1 } },
        });
        if (!changed.count)
          throw new InventoryError(
            "STALE",
            "Registro alterado. Atualize a lista antes de salvar.",
          );
        row = await db.inventoryAsset.findUniqueOrThrow({ where: { id } });
      } else row = await db.inventoryAsset.create({ data: input });
      await db.inventoryAssetEvent.create({
        data: {
          assetId: row.id,
          actorId: actor.id,
          actorName: actor.name,
          version: row.version,
          snapshot: JSON.parse(JSON.stringify(map(row))),
        },
      });
      return map(row);
    });
  }
  history(id: string) {
    return this.prisma.getClient().inventoryAssetEvent.findMany({
      where: { assetId: id },
      select: { id: true, actorName: true, version: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }
}

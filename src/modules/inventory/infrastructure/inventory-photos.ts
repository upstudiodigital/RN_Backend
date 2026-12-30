import { photoContentType } from "../../../shared/infrastructure/validated-image";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { jpgOrPng } from "../../../shared/infrastructure/validated-image";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { assetInput } from "../domain/inventory";

@Injectable()
export class InventoryPhotos {
  private readonly logger = new Logger(InventoryPhotos.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments,
  ) {}

  async save(
    id: string | null,
    version: number,
    body: unknown,
    photos: Express.Multer.File[],
    actor: { id: string; name: string },
    requestedSlots?: unknown,
  ) {
    const input = assetInput(body);
    if (!id && !input.identifier) throw new BadRequestException("Informe o código ou serial do item.");
    const slots: unknown = requestedSlots ?? photos.map((_, slot) => slot);
    if (
      !Array.isArray(slots) ||
      !slots.length ||
      slots.length !== photos.length ||
      new Set(slots).size !== slots.length ||
      slots.some((slot) => !Number.isInteger(slot) || slot < 0 || slot > 4)
    ) {
      throw new BadRequestException(
        "Selecione uma fotografia válida por ângulo.",
      );
    }
    const files = photos.map(jpgOrPng);
    const unique = new Set(
      files.map(({ bytes }) =>
        createHash("sha256").update(bytes).digest("hex"),
      ),
    );
    if (unique.size !== files.length)
      throw new BadRequestException(
        "Cada ângulo precisa de uma fotografia diferente.",
      );
    const created: string[] = [];
    const prisma = this.prisma.getClient();
    try {
      return await prisma.$transaction(
        async (db) => {
          let row;
          if (id) {
            const changed = await db.inventoryAsset.updateMany({
              where: { id, version, archivedAt: null },
              data: { ...input, version: { increment: 1 } },
            });
            if (!changed.count)
              throw new ConflictException(
                "Equipamento alterado. Atualize a tela.",
              );
            row = await db.inventoryAsset.findUniqueOrThrow({ where: { id } });
          } else row = await db.inventoryAsset.create({ data: input });
          const existing = await db.inventoryPhoto.findMany({
            where: { assetId: row.id },
          });
          if (
            new Set([...existing.map(({ slot }) => slot), ...slots]).size !== 5
          ) {
            throw new BadRequestException(
              "Complete as cinco fotografias, uma por ângulo.",
            );
          }
          for (const [index, file] of files.entries()) {
            const slot: number = slots[index];
            const previous = existing.find((photo) => photo.slot === slot);
            const remote = await this.cloud.upload(
              "inventory",
              file,
              previous?.photoPublicId,
            );
            if (!previous) created.push(remote.cloudPublicId);
            const photo = {
              photoId: remote.cloudAssetId,
              photoPublicId: remote.cloudPublicId,
              photoUrl: remote.cloudUrl,
            };
            await db.inventoryPhoto.upsert({
              where: { assetId_slot: { assetId: row.id, slot } },
              create: { ...photo, assetId: row.id, slot },
              update: photo,
            });
          }
          await db.inventoryAssetEvent.create({
            data: {
              assetId: row.id,
              actorId: actor.id,
              actorName: actor.name,
              version: row.version,
              snapshot: JSON.parse(JSON.stringify({ ...row, photoCount: 5 })),
            },
          });
          return { ...row, photoCount: 5 };
        },
        { timeout: 175_000 },
      );
    } catch (error) {
      for (const publicId of created) {
        try {
          if (
            !(await prisma.inventoryPhoto.count({
              where: { photoPublicId: publicId },
            }))
          ) {
            await this.cloud.removeUnlinked(publicId);
          }
        } catch {
          this.logger.warn(
            "Falha ao verificar upload de inventário incompleto.",
          );
        }
      }
      throw error;
    }
  }

  async read(id: string, slot: number) {
    const photo = await this.prisma
      .getClient()
      .inventoryPhoto.findUnique({
        where: { assetId_slot: { assetId: id, slot } },
      });
    if (!photo) throw new NotFoundException("Fotografia não encontrada.");
    const bytes = await this.cloud.download(photo.photoId);
    return { bytes, mimeType: photoContentType(bytes) };
  }
}

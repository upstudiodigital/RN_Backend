import { photoContentType } from "../../../shared/infrastructure/validated-image";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { jpgOrPng } from "../../../shared/infrastructure/validated-image";
import { RequirePermissions } from "./auth-policy";
import { uuid } from "./account-validation";
import type { SessionRequest } from "./session-request";

@Controller("identity/users/:id/photo")
@RequirePermissions("users:manage")
export class AccountPhotoController {
  private readonly logger = new Logger(AccountPhotoController.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments,
  ) {}

  @Get()
  async read(@Param("id") rawId: string, @Res() response: Response) {
    const row = await this.prisma
      .getClient()
      .user.findUnique({
        where: { id: uuid(rawId) },
        select: { photoId: true },
      });
    if (!row?.photoId) throw new NotFoundException("Foto não encontrada.");
    const bytes = await this.cloud.download(row.photoId);
    response
      .set({
        "Content-Type": photoContentType(bytes),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { files: 1, fields: 0, fileSize: 3 * 1024 * 1024 },
    }),
  )
  async save(
    @Param("id") rawId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: SessionRequest,
  ) {
    const id = uuid(rawId);
    const image = jpgOrPng(file);
    const db = this.prisma.getClient();
    let createdPublicId: string | undefined;
    try {
      const photoUrl = await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
          const account = await tx.user.findUnique({
            where: { id },
            select: { employee: true, photoPublicId: true },
          });
          if (!account) throw new NotFoundException("Cadastro não encontrado.");
          const remote = await this.cloud.upload(
            account.employee ? "employees" : "users",
            image,
            account.photoPublicId ?? undefined,
          );
          if (!account.photoPublicId) createdPublicId = remote.cloudPublicId;
          await tx.user.update({
            where: { id },
            data: {
              photoId: remote.cloudAssetId,
              photoPublicId: remote.cloudPublicId,
              photoUrl: remote.cloudUrl,
              version: { increment: 1 },
            },
          });
          await tx.auditEvent.create({
            data: {
              userId: request.identity!.user.id,
              targetUserId: id,
              action: "identity.user.photo.updated",
            },
          });
          return this.cloud.deliveryUrl(remote.cloudUrl);
        },
        { timeout: 40_000 },
      );
      return { hasPhoto: true, photoUrl };
    } catch (error) {
      if (createdPublicId) {
        try {
          if (
            !(await db.user.count({
              where: { photoPublicId: createdPublicId },
            }))
          )
            await this.cloud.removeUnlinked(createdPublicId);
        } catch {
          this.logger.warn("Falha ao verificar upload de perfil incompleto.");
        }
      }
      throw error;
    }
  }

  @Delete()
  @HttpCode(204)
  async remove(@Param("id") rawId: string, @Req() request: SessionRequest) {
    const id = uuid(rawId);
    await this.prisma.getClient().$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
        const user = await tx.user.findUnique({
          where: { id },
          select: { photoPublicId: true },
        });
        if (!user) throw new NotFoundException("Cadastro não encontrado.");
        if (!user.photoPublicId) return;
        await this.cloud.removeUnlinked(user.photoPublicId);
        await tx.user.update({
          where: { id },
          data: {
            photoId: null,
            photoPublicId: null,
            photoUrl: null,
            version: { increment: 1 },
          },
        });
        await tx.auditEvent.create({
          data: {
            userId: request.identity!.user.id,
            targetUserId: id,
            action: "identity.user.photo.removed",
          },
        });
      },
      { timeout: 40_000 },
    );
  }
}

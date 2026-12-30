import { photoContentType } from "../../../shared/infrastructure/validated-image";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { jpgOrPng } from "../../../shared/infrastructure/validated-image";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Logger,
  NotFoundException,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { RequirePermissions } from "./auth-policy";
import { objectBody } from "./account-validation";
import type { SessionRequest } from "./session-request";

const locales = ["auto", "pt-BR", "pt-PT", "en-US", "es"] as const;
const wallpapers = ["default", "midnight", "terrain", "custom"] as const;
const themes = ["default", "ocean", "forest", "custom"] as const;
const base = {
  locale: "pt-BR",
  theme: "default",
  primary: "#a92339",
  secondary: "#1d3843",
  wallpaper: "default",
  panel: "#1d3843",
  card: "#1a4051",
};

function option<T extends string>(
  value: unknown,
  options: readonly T[],
): T | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !options.includes(value as T))
    throw new BadRequestException("Preferência inválida.");
  return value as T;
}
function color(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value))
    throw new BadRequestException("Selecione uma cor válida.");
  return value.toLowerCase();
}

@Controller("identity/preferences")
@RequirePermissions("admin:access")
export class UserPreferencesController {
  private readonly logger = new Logger(UserPreferencesController.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments,
  ) {}

  @Get("wallpaper")
  async wallpaper(@Req() request: SessionRequest, @Res() response: Response) {
    const row = await this.prisma
      .getClient()
      .user.findUniqueOrThrow({
        where: { id: request.identity!.user.id },
        select: { wallpaperId: true },
      });
    if (!row.wallpaperId)
      throw new NotFoundException("Papel de parede não encontrado.");
    const bytes = await this.cloud.download(row.wallpaperId);
    response
      .set({
        "Content-Type": photoContentType(bytes),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }

  @Post("wallpaper")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { files: 1, fields: 0, fileSize: 3 * 1024 * 1024 },
    }),
  )
  async uploadWallpaper(
    @Req() request: SessionRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const id = request.identity!.user.id;
    const image = jpgOrPng(file);
    const prisma = this.prisma.getClient();
    let createdPublicId: string | undefined;
    try {
      return await prisma.$transaction(
        async (db) => {
          await db.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
          const user = await db.user.findUniqueOrThrow({
            where: { id },
            select: { wallpaperPublicId: true },
          });
          const remote = await this.cloud.upload(
            "wallpapers",
            image,
            user.wallpaperPublicId ?? undefined,
          );
          if (!user.wallpaperPublicId) createdPublicId = remote.cloudPublicId;
          await db.user.update({
            where: { id },
            data: {
              wallpaperId: remote.cloudAssetId,
              wallpaperPublicId: remote.cloudPublicId,
              wallpaperUrl: remote.cloudUrl,
            },
          });
          return { hasWallpaper: true, wallpaperUrl: this.cloud.deliveryUrl(remote.cloudUrl) };
        },
        { timeout: 40_000 },
      );
    } catch (error) {
      if (createdPublicId) {
        try {
          if (
            !(await prisma.user.count({
              where: { wallpaperPublicId: createdPublicId },
            }))
          )
            await this.cloud.removeUnlinked(createdPublicId);
        } catch {
          this.logger.warn(
            "Falha ao verificar upload de papel de parede incompleto.",
          );
        }
      }
      throw error;
    }
  }

  @Get()
  async read(@Req() request: SessionRequest) {
    const row = await this.prisma.getClient().user.findUniqueOrThrow({
      where: { id: request.identity!.user.id },
      select: { preferences: true, wallpaperId: true, wallpaperUrl: true },
    });
    return {
      ...base,
      ...(row.preferences as Partial<typeof base> | null),
      hasWallpaper: row.wallpaperId !== null,
      wallpaperUrl: this.cloud.deliveryUrl(row.wallpaperUrl),
    };
  }

  @Patch()
  async patch(@Req() request: SessionRequest, @Body() value: unknown) {
    const input = objectBody(value, [
      "locale",
      "theme",
      "primary",
      "secondary",
      "wallpaper",
      "panel",
      "card",
    ]);
    const changes = {
      locale: option(input.locale, locales),
      theme: option(input.theme, themes),
      panel: color(input.panel),
      card: color(input.card),
      primary: color(input.primary),
      secondary: color(input.secondary),
      wallpaper: option(input.wallpaper, wallpapers),
    };
    const id = request.identity!.user.id;
    return this.prisma.getClient().$transaction(async (db) => {
      const [current] = await db.$queryRaw<
        { preferences: Partial<typeof base> | null; hasWallpaper: boolean; wallpaperUrl: string | null }[]
      >`
        SELECT preferences, "wallpaperUrl", ("wallpaperId" IS NOT NULL) AS "hasWallpaper" FROM users WHERE id = ${id}::uuid FOR UPDATE`;
      const preferences = {
        ...base,
        ...current.preferences,
        ...Object.fromEntries(
          Object.entries(changes).filter(([, value]) => value !== undefined),
        ),
      };
      if (preferences.wallpaper === "custom" && !current.hasWallpaper)
        throw new BadRequestException(
          "Envie uma imagem para o papel de parede.",
        );
      await db.user.update({ where: { id }, data: { preferences } });
      return { ...preferences, hasWallpaper: current.hasWallpaper, wallpaperUrl: this.cloud.deliveryUrl(current.wallpaperUrl) };
    });
  }
}

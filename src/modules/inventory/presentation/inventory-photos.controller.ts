import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Req,
  Res,
  UploadedFiles,
  UseFilters,
  UseInterceptors,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { uuid, version } from "../../identity/presentation/account-validation";
import { InventoryPhotos } from "../infrastructure/inventory-photos";
import { InventoryExceptionFilter } from "./inventory.controller";

function payload(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 32000)
    throw new BadRequestException("Dados de inventário inválidos.");
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new BadRequestException("Dados de inventário inválidos.");
  }
}
const images = () =>
  UseInterceptors(
    FilesInterceptor("photos", 5, {
      storage: memoryStorage(),
      limits: {
        fileSize: 3 * 1024 * 1024,
        files: 5,
        fields: 2,
        fieldSize: 32000,
      },
    }),
  );

@Controller()
@UseFilters(InventoryExceptionFilter)
export class InventoryPhotosController {
  constructor(
    @Inject(InventoryPhotos) private readonly photos: InventoryPhotos,
  ) {}

  @Post("inventory/with-photos")
  @RequirePermissions("inventory:write")
  @images()
  create(
    @Body("asset") raw: unknown,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Req() request: SessionRequest,
  ) {
    return this.photos.save(
      null,
      0,
      payload(raw),
      files ?? [],
      request.identity!.user,
    );
  }

  @Put("inventory/:id/with-photos")
  @RequirePermissions("inventory:write")
  @images()
  update(
    @Param("id") id: string,
    @Body("asset") raw: unknown,
    @Body("slots") rawSlots: unknown,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Req() request: SessionRequest,
  ) {
    const body = payload(raw);
    return this.photos.save(
      uuid(id),
      version(body?.version),
      body,
      files ?? [],
      request.identity!.user,
      rawSlots === undefined ? undefined : payload(rawSlots),
    );
  }

  @Get("inventory/:id/photos/:slot")
  @RequirePermissions("inventory:read")
  read(
    @Param("id") id: string,
    @Param("slot") slot: string,
    @Res() response: Response,
  ) {
    return this.send(id, slot, response);
  }

  @Get("financial/equipment/:id/photos/:slot")
  @RequirePermissions("financial:read")
  readForAllocation(
    @Param("id") id: string,
    @Param("slot") slot: string,
    @Res() response: Response,
  ) {
    return this.send(id, slot, response);
  }

  private async send(id: string, slot: string, response: Response) {
    if (!/^[0-4]$/.test(slot))
      throw new BadRequestException("Ângulo inválido.");
    const photo = await this.photos.read(uuid(id), Number(slot));
    response
      .set({
        "Content-Type": photo.mimeType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(photo.bytes);
  }
}

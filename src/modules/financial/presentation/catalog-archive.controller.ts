import { Body, ConflictException, Controller, Delete, HttpCode, Inject, Param, Req } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { RequirePermissions, type SessionRequest } from '../../identity/identity.contract';
import { objectBody, uuid, version } from '../../identity/presentation/account-validation';

@Controller()
export class CatalogArchiveController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Delete('inventory/:id')
  @RequirePermissions('inventory:write')
  @HttpCode(204)
  asset(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    return this.remove('inventoryAsset', uuid(id), version(objectBody(body, ['version']).version), request.identity!.user.id);
  }

  @Delete('quotations/catalog/:id')
  @RequirePermissions('quotations:write')
  @HttpCode(204)
  item(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    return this.remove('commercialItem', uuid(id), version(objectBody(body, ['version']).version), request.identity!.user.id);
  }

  @Delete('parties/:id')
  @RequirePermissions('parties:write')
  @HttpCode(204)
  party(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    return this.remove('party', uuid(id), version(objectBody(body, ['version']).version), request.identity!.user.id);
  }

  private async remove(kind: 'inventoryAsset' | 'commercialItem' | 'party', id: string, version: number, actorId: string) {
    await this.prisma.getClient().$transaction(async (db) => {
      const where = { id, version, archivedAt: null };
      const data = { archivedAt: new Date(), version: { increment: 1 } };
      const result = kind === 'inventoryAsset'
        ? await db.inventoryAsset.updateMany({ where, data: { ...data, available: false } })
        : kind === 'commercialItem'
          ? await db.commercialItem.updateMany({ where, data: { ...data, active: false } })
          : await db.party.updateMany({ where, data: { ...data, active: false } });
      if (!result.count) throw new ConflictException('Cadastro indisponível ou já alterado. Atualize a lista.');
      await db.auditEvent.create({ data: { userId: actorId, action: 'catalog.record.archived', details: { id, kind, version } } });
    });
  }
}

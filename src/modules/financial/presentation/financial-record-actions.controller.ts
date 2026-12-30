import { BadRequestException, ConflictException, Controller, Delete, HttpCode, Inject, NotFoundException, Param, Patch, Body, Req } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { RequirePermissions, type SessionRequest } from '../../identity/identity.contract';
import { objectBody, uuid, version } from '../../identity/presentation/account-validation';

@Controller('financial/records/:id')
@RequirePermissions('financial:write')
export class FinancialRecordActionsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Delete()
  @HttpCode(204)
  archive(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    return this.change(uuid(id), version(objectBody(body, ['version']).version), request.identity!.user.id, true);
  }

  @Patch('cancel')
  @HttpCode(204)
  cancel(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    return this.change(uuid(id), version(objectBody(body, ['version']).version), request.identity!.user.id, false);
  }

  private async change(id: string, currentVersion: number, actorId: string, archive: boolean) {
    await this.prisma.getClient().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const row = await tx.financialRecord.findFirst({ where: { id, archivedAt: null, kind: { in: ['contract', 'procurement', 'invoice'] } } });
      if (!row) throw new NotFoundException('Registro não encontrado.');
      if (row.version !== currentVersion) throw new ConflictException('Registro alterado. Atualize a lista.');
      const approved = row.status === 'approved' || row.status === 'signed';
      const canCancel = row.kind === 'invoice' ? row.status !== 'canceled' : approved;
      if (!archive && !canCancel) throw new BadRequestException('A situação atual não permite cancelar este registro.');
      const cancel = !archive || approved;
      const updated = await tx.financialRecord.updateMany({
        where: { id, version: currentVersion },
        data: { ...(cancel ? { status: 'canceled' } : {}), ...(archive ? { archivedAt: new Date() } : {}), version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException('Registro alterado. Atualize a lista.');
      await tx.equipmentReservation.deleteMany({ where: { recordId: id } });
      const events = [...(cancel ? ['financial.record.canceled'] : []), ...(archive ? ['financial.record.archived'] : [])];
      await tx.auditEvent.createMany({ data: events.map((action) => ({
        action, userId: actorId, details: { recordId: id, kind: row.kind, previousStatus: row.status },
      })) });
    });
  }
}

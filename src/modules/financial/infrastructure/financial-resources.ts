import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";

const supported = ["contract", "procurement"];

@Injectable()
export class FinancialResources {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get(id: string) {
    const db = this.prisma.getClient();
    const [record, teams, assets] = await db.$transaction(
      [
        db.financialRecord.findUnique({
          where: { id },
          select: {
            kind: true,
            serviceOrders: { where: { archivedAt: null }, take: 1, select: { id: true } },
            status: true,
            version: true,
            teamId: true,
            reservations: {
              select: { assetId: true, startDate: true, endDate: true },
              orderBy: { assetId: "asc" },
            },
          },
        }),
        db.team.findMany({
          where: { deletedAt: null },
          select: { id: true, code: true, name: true, active: true },
          orderBy: { name: "asc" },
        }),
        db.inventoryAsset.findMany({
          select: {
            id: true,
            name: true,
            identifier: true,
            available: true,
            unavailableReason: true,
            notes: true,
            _count: { select: { photos: true } },
          },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    if (!record || !supported.includes(record.kind))
      throw new NotFoundException("Contrato ou licitação não encontrado.");
    return {
      ...record,
      serviceOrderId: record.serviceOrders[0]?.id ?? null,
      teams,
      assets: assets.map(({ _count, ...asset }) => ({
        ...asset,
        photoCount: _count.photos,
      })),
      reservations: record.reservations.map((reservation) => ({
        assetId: reservation.assetId,
        startDate: reservation.startDate.toISOString().slice(0, 10),
        endDate: reservation.endDate.toISOString().slice(0, 10),
      })),
    };
  }

  async save(
    id: string,
    actorId: string,
    input: {
      version: number;
      teamId?: string | null;
      reservations?: { assetId: string; startDate: Date; endDate: Date }[];
    },
  ) {
    await this.prisma.getClient().$transaction(async (db) => {
      // Serialize resource changes across contracts and procurements, and against team membership edits.
      await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const record = await db.financialRecord.findUnique({ where: { id, archivedAt: null } });
      if (!record || !supported.includes(record.kind))
        throw new NotFoundException("Contrato ou licitação não encontrado.");
      if (record.version !== input.version)
        throw new ConflictException("Registro alterado. Reabra o formulário.");
      if (
        record.status === "canceled" &&
        (input.teamId || input.reservations?.length)
      ) {
        throw new BadRequestException(
          "Remova os vínculos do registro cancelado para liberar os recursos.",
        );
      }
      if (input.teamId && input.teamId !== record.teamId) {
        const team = await db.team.findFirst({
          where: {
            id: input.teamId,
            active: true,
            deletedAt: null,
            members: { some: { user: { employee: true, active: true, operationalAvailable: true } } },
          },
          select: { id: true },
        });
        if (!team)
          throw new BadRequestException(
            "Selecione uma equipe ativa com funcionários disponíveis.",
          );
      }
      const touched = await db.financialRecord.updateMany({
        where: { id, version: input.version },
        data: { teamId: input.teamId, version: { increment: 1 } },
      });
      if (!touched.count)
        throw new ConflictException("Registro alterado. Reabra o formulário.");

      if (input.reservations !== undefined) {
        for (const reservation of [...input.reservations].sort((a, b) =>
          a.assetId.localeCompare(b.assetId),
        )) {
          const [asset] = await db.$queryRaw<
            { name: string; available: boolean }[]
          >`
            SELECT name, available FROM inventory_assets WHERE id = ${reservation.assetId}::uuid FOR UPDATE`;
          if (!asset?.available)
            throw new BadRequestException(
              "Selecione apenas equipamentos disponíveis no inventário.",
            );
          const conflict = await db.equipmentReservation.findFirst({
            where: {
              recordId: { not: id },
              assetId: reservation.assetId,
              startDate: { lte: reservation.endDate },
              endDate: { gte: reservation.startDate },
            },
            select: { assetId: true },
          });
          const orderConflict = await db.serviceOrderEquipment.findFirst({ where: { assetId: reservation.assetId, startDate: { lte: reservation.endDate }, endDate: { gte: reservation.startDate }, order: { originId: null, archivedAt: null, status: { not: 'canceled' } } } });
          if (conflict || orderConflict)
            throw new ConflictException(
              `${asset.name} já está reservado em parte desse período.`,
            );
        }
        await db.equipmentReservation.deleteMany({ where: { recordId: id } });
        if (input.reservations.length)
          await db.equipmentReservation.createMany({
            data: input.reservations.map((reservation) => ({
              ...reservation,
              recordId: id,
            })),
          });
      }
      await db.auditEvent.create({
        data: {
          userId: actorId,
          action: "financial.resources.updated",
          details: {
            recordId: id,
            teamChanged: input.teamId !== undefined,
            equipmentChanged: input.reservations !== undefined,
          },
        },
      });
    });
  }
  async getOrder(id: string) {
    const db = this.prisma.getClient();
    const order = await db.serviceOrder.findFirst({ where: { id, archivedAt: null }, include: { equipment: true } });
    if (!order) throw new NotFoundException('Ordem não encontrada.');
    if (order.originId) return this.get(order.originId);
    const [teams, assets] = await Promise.all([
      db.team.findMany({ where: { deletedAt: null }, select: { id: true, code: true, name: true, active: true } }),
      db.inventoryAsset.findMany({ select: { id: true, name: true, identifier: true, available: true, unavailableReason: true, notes: true, _count: { select: { photos: true } } } }),
    ]);
    return { version: order.version, status: order.status, teamId: order.teamId, serviceOrderId: order.id, teams, assets: assets.map(({ _count, ...asset }) => ({ ...asset, photoCount: _count.photos })), reservations: order.equipment.map(row => ({ assetId: row.assetId, startDate: row.startDate.toISOString().slice(0, 10), endDate: row.endDate.toISOString().slice(0, 10) })) };
  }
  async saveOrder(id: string, actorId: string, input: { version: number; teamId?: string | null; reservations?: { assetId: string; startDate: Date; endDate: Date }[] }) {
    const db = this.prisma.getClient();
    const order = await db.serviceOrder.findFirst({ where: { id, archivedAt: null } });
    if (!order) throw new NotFoundException('Ordem não encontrada.');
    if (order.originId) return this.save(order.originId, actorId, input);
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const current = await tx.serviceOrder.findFirst({ where: { id, archivedAt: null } });
      if (!current || current.originId || current.version !== input.version) throw new ConflictException('Ordem alterada. Reabra o formulário.');
      if (current.status === 'canceled' && (input.teamId || input.reservations?.length)) throw new BadRequestException('Ordem cancelada. Remova os vínculos.');
      if (input.teamId && !await tx.team.count({ where: { id: input.teamId, active: true, deletedAt: null } })) throw new BadRequestException('Selecione uma equipe ativa.');
      for (const row of input.reservations ?? []) {
        if (!await tx.inventoryAsset.count({ where: { id: row.assetId, available: true } })) throw new BadRequestException('Equipamento indisponível.');
        const range = { assetId: row.assetId, startDate: { lte: row.endDate }, endDate: { gte: row.startDate } };
        if (await tx.equipmentReservation.count({ where: range }) || await tx.serviceOrderEquipment.count({ where: { ...range, orderId: { not: id }, order: { originId: null, archivedAt: null, status: { not: 'canceled' } } } })) throw new ConflictException('Equipamento reservado nesse período.');
      }
      await tx.serviceOrder.update({ where: { id }, data: { teamId: input.teamId, version: { increment: 1 } } });
      if (input.reservations) {
        await tx.serviceOrderEquipment.deleteMany({ where: { orderId: id } });
        if (input.reservations.length) await tx.serviceOrderEquipment.createMany({ data: input.reservations.map(row => ({ ...row, orderId: id })) });
      }
      await tx.auditEvent.create({ data: { userId: actorId, action: 'service_order.resources.updated', details: { serviceOrderId: id } } });
    });
  }

}

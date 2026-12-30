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
          if (conflict)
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
}

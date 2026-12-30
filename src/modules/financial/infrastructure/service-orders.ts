import { randomUUID } from "node:crypto";
import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { QuoteError } from "../../quotations/domain/quotation";
import type { Prisma } from "../../../generated/prisma/client";
import type { orderInput } from "../domain/service-order";

const person = { id: true, name: true, active: true, photoUrl: true } as const;
const asset = { id: true, name: true, photos: { take: 1, orderBy: { slot: 'asc' as const }, select: { photoUrl: true } } } as const;
const team = { id: true, name: true, members: { select: { user: { select: person } } } } as const;
const origin = { id: true, title: true, reference: true, kind: true, status: true, team: { select: team }, reservations: { select: { asset: { select: asset } } } } as const;
const include = {
  origin: { select: origin },
  team: { select: team },
  equipment: { select: { asset: { select: asset } } },
  _count: { select: { attachments: { where: { removedAt: null } } } },
  assignees: {
    select: { user: { select: person } },
    orderBy: { userId: "asc" },
  },
} satisfies Prisma.ServiceOrderInclude;
type Row = Prisma.ServiceOrderGetPayload<{ include: typeof include }>;
const ownerKinds = ["contract", "procurement"] as const;
const missing = () =>
  new QuoteError("NOT_FOUND", "Ordem de serviço não encontrada.");
const stale = () =>
  new QuoteError("STALE", "A ordem foi alterada. Reabra o formulário.");
const map = ({ assignees, openedDate, dueDate, _count, ...row }: Row) => ({
  ...row,
  attachmentCount: _count.attachments,
  assignees: (row.origin ? row.origin.team : row.team)?.members.map(({ user }) => user) ?? assignees.map(({ user }) => user),
  team: row.origin ? row.origin.team : row.team,
  equipment: row.origin ? row.origin.reservations.map(({ asset }) => asset) : row.equipment.map(({ asset }) => asset),
  openedDate: openedDate.toISOString().slice(0, 10),
  dueDate: dueDate?.toISOString().slice(0, 10) ?? null,
});

@Injectable()
export class ServiceOrders {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService, @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments) {}

  private present(row: Row) {
    const mapped = map(row);
    return { ...mapped, assignees: mapped.assignees.map(person => ({ ...person, photoUrl: this.cloud.deliveryUrl(person.photoUrl) })), equipment: mapped.equipment.map(item => ({ ...item, photoUrl: this.cloud.deliveryUrl(item.photos[0]?.photoUrl) })) };
  }
  async ensureForOrigin(originId: string, actorId: string) {
    return this.prisma.getClient().$transaction(async db => {
      await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const existing = await db.serviceOrder.findFirst({ where: { originId, archivedAt: null }, include });
      if (existing) return this.present(existing);
      const source = await db.financialRecord.findFirst({ where: { id: originId, archivedAt: null, kind: { in: ['contract', 'procurement'] }, status: { not: 'canceled' } } });
      if (!source) throw missing();
      const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
      const order = await db.serviceOrder.create({ data: { originId, number: `OS-${randomUUID().slice(0, 8).toUpperCase()}`, title: source.title, description: source.notes || source.title, notes: '', status: 'open', openedDate: today, dueDate: source.dueDate && source.dueDate >= today ? source.dueDate : null }, include });
      await db.auditEvent.create({ data: { userId: actorId, action: 'service_order.created', details: { serviceOrderId: order.id, originId } } });
      return this.present(order);
    });
  }

  async list(page: number, search: string, status = "") {
    const where: Prisma.ServiceOrderWhereInput = {
      archivedAt: null,
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { number: { contains: search, mode: "insensitive" } },
              { location: { contains: search, mode: "insensitive" } },
              { origin: { is: { OR: [{ title: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }] } } },
            ],
          }
        : {}),
    };
    const db = this.prisma.getClient();
    const [rows, total] = await db.$transaction([
      db.serviceOrder.findMany({
        where,
        include,
        orderBy: [{ openedDate: "desc" }, { id: "desc" }],
        take: 10,
        skip: (page - 1) * 10,
      }),
      db.serviceOrder.count({ where }),
    ]);
    const summary = await db.serviceOrder.groupBy({ by: ['status'], where: { archivedAt: null }, _count: true });
    return { items: rows.map(row => this.present(row)), total, summary: Object.fromEntries(summary.map(row => [row.status, row._count])) };
  }

  async history(id: string) {
    const db = this.prisma.getClient();
    if (!(await db.serviceOrder.count({ where: { id, archivedAt: null } })))
      throw missing();
    const rows = await db.auditEvent.findMany({
      where: {
        action: { startsWith: "service_order." },
        details: { path: ["serviceOrderId"], equals: id },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, action: true, createdAt: true },
      take: 50,
    });
    return rows;
  }

  async options() {
    const db = this.prisma.getClient();
    const [origins, people] = await db.$transaction([
      db.financialRecord.findMany({
        where: { kind: { in: [...ownerKinds] }, archivedAt: null, status: { not: "canceled" } },
        select: origin,
        orderBy: { title: "asc" },
      }),
      db.user.findMany({
        where: { employee: true, active: true },
        select: person,
        orderBy: { name: "asc" },
      }),
    ]);
    return { origins, people };
  }

  async save(
    id: string | null,
    version: number,
    { assigneeIds, ...input }: ReturnType<typeof orderInput>,
    actorId: string,
  ) {
    try {
      return await this.prisma.getClient().$transaction(async (db) => {
        await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
        const current = id
          ? await db.serviceOrder.findFirst({
              where: { id, archivedAt: null },
              include,
            })
          : null;
        if (id && !current) throw missing();
        if (current && current.version !== version) throw stale();
        if (input.originId && current?.originId !== input.originId) {
          const [owner] = await db.$queryRaw<
            { kind: string; status: string }[]
          >`
            SELECT kind, status FROM financial_records WHERE id = ${input.originId}::uuid FOR SHARE`;
          if (
            !owner ||
            !ownerKinds.some((kind) => kind === owner.kind) ||
            owner.status === "canceled"
          ) {
            throw new QuoteError(
              "INVALID",
              "Selecione um contrato ou uma licitação vigente.",
            );
          }
        }
        const existing = new Set(current?.assignees.map(({ user }) => user.id));
        const added = assigneeIds.filter((userId) => !existing.has(userId));
        if (
          added.length &&
          (await db.user.count({
            where: { id: { in: added }, employee: true, active: true },
          })) !== added.length
        ) {
          throw new QuoteError(
            "INVALID",
            "Selecione funcionários ativos como responsáveis.",
          );
        }
        const members = {
          createMany: { data: assigneeIds.map((userId) => ({ userId })) },
        };
        let row;
        if (id && input.originId && input.originId !== current?.originId) await db.serviceOrderEquipment.deleteMany({ where: { orderId: id } });
        if (id) {
          const touched = await db.serviceOrder.updateMany({
            where: { id, version, archivedAt: null },
            data: { ...input, ...(input.originId ? { teamId: null } : {}), version: { increment: 1 } },
          });
          if (!touched.count) throw stale();
          row = await db.serviceOrder.update({
            where: { id },
            data: { assignees: { deleteMany: {}, ...members } },
            include,
          });
        } else {
          row = await db.serviceOrder.create({
            data: {
              ...input,
              ...(assigneeIds.length ? { assignees: members } : {}),
            },
            include,
          });
        }
        await db.auditEvent.create({
          data: {
            userId: actorId,
            action: id ? "service_order.updated" : "service_order.created",
            details: {
              serviceOrderId: row.id,
              version: row.version,
              status: row.status,
            },
          },
        });
        return this.present(row);
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ConflictException("Já existe uma ordem com esse número.");
      }
      throw error;
    }
  }

  async archive(id: string, version: number, actorId: string) {
    await this.prisma.getClient().$transaction(async (db) => {
      const touched = await db.serviceOrder.updateMany({
        where: {
          id,
          version,
          archivedAt: null,
          status: { in: ["completed", "canceled"] },
        },
        data: { archivedAt: new Date(), version: { increment: 1 } },
      });
      if (!touched.count)
        throw new ConflictException(
          "Atualize a tela e verifique se a ordem foi concluída ou cancelada.",
        );
      await db.auditEvent.create({
        data: {
          userId: actorId,
          action: "service_order.archived",
          details: { serviceOrderId: id, version: version + 1 },
        },
      });
    });
  }
}

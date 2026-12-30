import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { QuoteError } from "../../quotations/domain/quotation";
import type { Prisma } from "../../../generated/prisma/client";
import type { orderInput } from "../domain/service-order";

const origin = { id: true, title: true, kind: true, status: true } as const;
const person = { id: true, name: true, active: true } as const;
const include = {
  origin: { select: origin },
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
  assignees: assignees.map(({ user }) => user),
  openedDate: openedDate.toISOString().slice(0, 10),
  dueDate: dueDate?.toISOString().slice(0, 10) ?? null,
});

@Injectable()
export class ServiceOrders {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(page: number, search: string) {
    const where: Prisma.ServiceOrderWhereInput = {
      archivedAt: null,
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { number: { contains: search, mode: "insensitive" } },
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
    return { items: rows.map(map), total };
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
        if (id) {
          const touched = await db.serviceOrder.updateMany({
            where: { id, version, archivedAt: null },
            data: { ...input, version: { increment: 1 } },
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
        return map(row);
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

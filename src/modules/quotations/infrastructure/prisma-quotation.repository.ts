import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type {
  CommercialItem,
  Prisma,
  Quotation as Row,
  QuoteRevision,
} from "../../../generated/prisma/client";
import {
  QuoteError,
  type Actor,
  type QuoteSearch,
  type Snapshot,
  type Status,
} from "../domain/quotation";
import type {
  CatalogItem,
  Quotation,
  QuotationRepository,
} from "../application/quotation.repository";
const catalogItem = (row: CommercialItem): CatalogItem => ({
  ...row,
  price: row.price.toFixed(2),
  cost: row.cost.toFixed(2),
});
const quotation = (row: Row & { revisions: QuoteRevision[] }): Quotation => ({
  ...row,
  revisions: row.revisions.map((r) => ({
    revision: r.revision,
    payload: r.payload as unknown as Snapshot,
    approvedAt: r.approvedAt,
    createdAt: r.createdAt,
    actorName: r.actorName,
  })),
});
const stale = () =>
  new QuoteError("STALE", "Registro alterado. Atualize antes de salvar.");
@Injectable()
export class PrismaQuotationRepository implements QuotationRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async catalog(page: number, search: string, activeOnly: boolean) {
    const db = this.prisma.getClient();
    const where = {
      name: { contains: search, mode: "insensitive" as const },
      ...(activeOnly ? { active: true } : {}),
    };
    const [rows, total] = await db.$transaction([
      db.commercialItem.findMany({
        where: { ...where, archivedAt: null },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: 20,
        skip: (page - 1) * 20,
      }),
      db.commercialItem.count({ where: { ...where, archivedAt: null } }),
    ]);
    return { items: rows.map(catalogItem), total };
  }
  async catalogFind(ids: string[]) {
    return (
      await this.prisma
        .getClient()
        .commercialItem.findMany({ where: { id: { in: ids } } })
    ).map(catalogItem);
  }
  async catalogSave(
    id: string | null,
    version: number,
    input: Omit<CatalogItem, "id" | "version">,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      let row: CommercialItem;
      if (id) {
        const updated = await db.commercialItem.updateMany({
          where: { id, version },
          data: { ...input, version: { increment: 1 } },
        });
        if (!updated.count) throw stale();
        row = await db.commercialItem.findUniqueOrThrow({ where: { id } });
      } else row = await db.commercialItem.create({ data: input });
      await db.commercialItemEvent.create({
        data: {
          itemId: row.id,
          actorId: actor.id,
          actorName: actor.name,
          version: row.version,
        },
      });
      return catalogItem(row);
    });
  }
  async list(query: QuoteSearch) {
    const db = this.prisma.getClient();
    const where: Prisma.QuotationWhereInput = {
      ...(query.partyId ? { partyId: query.partyId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { customerName: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await db.$transaction([
      db.quotation.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 10,
        skip: (query.page - 1) * 10,
      }),
      db.quotation.count({ where }),
    ]);
    return { items, total };
  }
  async find(id: string) {
    const row = await this.prisma
      .getClient()
      .quotation.findUnique({
        where: { id },
        include: {
          revisions: { orderBy: { revision: "desc" } },
          events: {
            where: { action: { in: ["status.APPROVED", "status.ACCEPTED"] } },
            select: {
              action: true,
              actorName: true,
              revision: true,
              createdAt: true,
            },
            orderBy: { createdAt: "asc" },
          },
        },
      });
    return row ? { ...quotation(row), approvalRecords: row.events } : null;
  }
  async save(
    id: string | null,
    version: number,
    snapshot: Snapshot,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const planning = snapshot.planning;
      if (planning?.assigneeIds.length) {
        await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
        const ids = { in: planning.assigneeIds };
        const select = { id: true, name: true } as const;
        const assignedNames =
          planning.assignmentType === "TEAM"
            ? await db.team.findMany({
                where: {
                  id: ids,
                  active: true,
                  members: { some: { user: { active: true, employee: true } } },
                },
                select,
              })
            : await db.user.findMany({
                where: { id: ids, active: true, employee: true },
                select,
              });
        if (assignedNames.length !== planning.assigneeIds.length)
          throw new QuoteError(
            "INVALID",
            "Selecione apenas equipes disponíveis ou funcionários ativos.",
          );
        snapshot = { ...snapshot, assignedNames };
      }
      const data = {
        title: snapshot.title,
        partyId: snapshot.partyId,
        customerName: snapshot.customer.name ?? "Cliente não informado",
        opportunityId: snapshot.opportunityId,
      };
      let row: Row;
      if (id) {
        const current = await db.quotation.findUnique({ where: { id } });
        if (!current)
          throw new QuoteError("NOT_FOUND", "Orçamento não encontrado");
        if (current.version !== version) throw stale();
        if (["ACCEPTED", "CANCELED"].includes(current.status))
          throw new QuoteError("INVALID", "Orçamento encerrado");
        const changed = await db.quotation.updateMany({
          where: { id, version },
          data: {
            ...data,
            status: "DRAFT",
            version: { increment: 1 },
            currentRevision: { increment: 1 },
          },
        });
        if (!changed.count) throw stale();
        row = await db.quotation.findUniqueOrThrow({ where: { id } });
      } else row = await db.quotation.create({ data });
      await db.quoteRevision.create({
        data: {
          quotationId: row.id,
          revision: row.currentRevision,
          payload: JSON.parse(
            JSON.stringify(snapshot),
          ) as Prisma.InputJsonValue,
          total: snapshot.total,
          totalCost: snapshot.totalCost,
          validUntil: new Date(snapshot.validUntil + "T00:00:00Z"),
          actorId: actor.id,
          actorName: actor.name,
        },
      });
      await db.quoteEvent.create({
        data: {
          quotationId: row.id,
          actorId: actor.id,
          actorName: actor.name,
          revision: row.currentRevision,
          action: id ? "revised" : "created",
        },
      });
      return quotation(
        await db.quotation.findUniqueOrThrow({
          where: { id: row.id },
          include: { revisions: { orderBy: { revision: "desc" } } },
        }),
      );
    });
  }
  async transition(
    id: string,
    version: number,
    from: Status,
    to: Status,
    note: string,
    revision: number,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const changed = await db.quotation.updateMany({
        where: { id, version, status: from, currentRevision: revision },
        data: { status: to, version: { increment: 1 } },
      });
      if (!changed.count) throw stale();
      if (to === "APPROVED")
        await db.quoteRevision.update({
          where: { quotationId_revision: { quotationId: id, revision } },
          data: { approvedBy: actor.id, approvedAt: new Date() },
        });
      await db.quoteEvent.create({
        data: {
          quotationId: id,
          actorId: actor.id,
          actorName: actor.name,
          revision,
          action: `status.${to}`,
          note: note || null,
        },
      });
      return quotation(
        await db.quotation.findUniqueOrThrow({
          where: { id },
          include: { revisions: { orderBy: { revision: "desc" } } },
        }),
      );
    });
  }
  async remove(id: string, version: number, actor: Actor) {
    await this.prisma.getClient().$transaction(async (db) => {
      const deleted = await db.quotation.deleteMany({ where: { id, version, status: { in: ['DRAFT', 'CANCELED'] } } });
      if (!deleted.count) throw stale();
      await db.auditEvent.create({ data: { userId: actor.id, action: `quotations.deleted:${id}` } });
    });
  }
  async history(quotationId: string, page: number) {
    const db = this.prisma.getClient();
    const [items, total] = await db.$transaction([
      db.quoteEvent.findMany({
        where: { quotationId },
        select: {
          id: true,
          action: true,
          actorName: true,
          revision: true,
          note: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
        skip: (page - 1) * 10,
      }),
      db.quoteEvent.count({ where: { quotationId } }),
    ]);
    return { items, total };
  }
}

import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type { Prisma } from "../../../generated/prisma/client";

export const payableFilters = [
  "all",
  "pending",
  "overdue",
  "paid",
  "scheduled",
  "canceled",
] as const;
export type PayableFilter = (typeof payableFilters)[number];
type FilterInput = {
  status: PayableFilter;
  from: string | null;
  to: string | null;
  search: string;
  page: number;
};

@Injectable()
export class Payables {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(filter: FilterInput) {
    const db = this.prisma.getClient();
    const today = new Date(
      new Date().toLocaleDateString("sv-SE", {
        timeZone: "America/Sao_Paulo",
      }) + "T00:00:00Z",
    );
    const scope: Prisma.FinancialRecordWhereInput = {
      kind: "payable",
      archivedAt: null,
      title: filter.search
        ? { contains: filter.search, mode: "insensitive" }
        : undefined,
      dueDate:
        filter.from || filter.to
          ? {
              gte: filter.from ? new Date(filter.from) : undefined,
              lte: filter.to ? new Date(filter.to) : undefined,
            }
          : undefined,
    };
    const overdue: Prisma.FinancialRecordWhereInput = {
      status: { in: ["pending", "scheduled"] },
      dueDate: { lt: today },
    };
    const future = { gte: today };
    const filters: Record<PayableFilter, Prisma.FinancialRecordWhereInput> = {
      all: {},
      overdue,
      paid: { status: "paid" },
      canceled: { status: "canceled" },
      pending: { status: "pending", dueDate: future },
      scheduled: { status: "scheduled", dueDate: future },
    };
    const where = { AND: [scope, filters[filter.status]] };
    const [rows, total, allCount, pending, paid, late] = await db.$transaction(
      [
        db.financialRecord.findMany({
          where,
          orderBy: [{ dueDate: "asc" }, { id: "asc" }],
          skip: (filter.page - 1) * 10,
          take: 10,
        }),
        db.financialRecord.count({ where }),
        db.financialRecord.count({ where: scope }),
        db.financialRecord.aggregate({
          where: {
            AND: [
              scope,
              { status: { in: ["pending", "scheduled"] }, dueDate: future },
            ],
          },
          _sum: { amount: true },
        }),
        db.financialRecord.aggregate({
          where: { AND: [scope, filters.paid] },
          _sum: { amount: true },
        }),
        db.financialRecord.aggregate({
          where: { AND: [scope, overdue] },
          _sum: { amount: true },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        version: row.version,
        notes: row.notes,
        sourceStatus: row.status,
        status:
          ["pending", "scheduled"].includes(row.status) &&
          row.dueDate &&
          row.dueDate < today
            ? "overdue"
            : row.status,
        dueDate: row.dueDate?.toISOString().slice(0, 10),
        paidDate: row.paidDate?.toISOString().slice(0, 10) ?? null,
        amount: row.amount?.toFixed(2) ?? "0.00",
      })),
      total,
      summary: {
        count: allCount,
        pending: pending._sum.amount?.toFixed(2) ?? "0.00",
        paid: paid._sum.amount?.toFixed(2) ?? "0.00",
        overdue: late._sum.amount?.toFixed(2) ?? "0.00",
      },
    };
  }

  async archive(id: string, version: number, actorId: string) {
    await this.prisma.getClient().$transaction(async (db) => {
      const result = await db.financialRecord.updateMany({
        where: {
          id,
          kind: "payable",
          version,
          archivedAt: null,
          status: { not: "paid" },
        },
        data: { archivedAt: new Date(), version: { increment: 1 } },
      });
      if (!result.count)
        throw new ConflictException(
          "Atualize a tela. Contas realizadas devem permanecer no histórico.",
        );
      await db.auditEvent.create({
        data: {
          userId: actorId,
          action: "financial.payable.archived",
          details: { recordId: id, version: version + 1 },
        },
      });
    });
  }
}

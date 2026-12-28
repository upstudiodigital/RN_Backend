import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type {
  Opportunity as DbOpportunity,
  CrmActivity as DbActivity,
  Prisma,
} from "../../../generated/prisma/client";
import type {
  ActivityData,
  CrmRepository,
  OpportunityData,
} from "../application/crm.repository";
import {
  CrmError,
  STAGES,
  type Actor,
  type ActivityInput,
  type CrmSearch,
  type Stage,
} from "../domain/crm";
const opportunity = (row: DbOpportunity) => ({
  ...row,
  estimatedAmount: row.estimatedAmount?.toFixed(2) ?? null,
});
const activity = (row: DbActivity) => ({
  ...row,
  dueDate: row.dueDate.toISOString().slice(0, 10),
});
function where(
  query: CrmSearch,
  withStage = true,
): Prisma.OpportunityWhereInput {
  return {
    ...(withStage && query.stage ? { stage: query.stage } : {}),
    ...(query.ownerId ? { ownerId: query.ownerId } : {}),
    ...(query.search
      ? {
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { customerName: { contains: query.search, mode: "insensitive" } },
            { contactName: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}
const stale = () =>
  new CrmError(
    "STALE",
    "O registro mudou. Atualize a tela antes de salvar novamente.",
  );
@Injectable()
export class PrismaCrmRepository implements CrmRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async list(query: CrmSearch) {
    const db = this.prisma.getClient();
    const filter = where(query);
    const [rows, total] = await db.$transaction([
      db.opportunity.findMany({
        where: filter,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * 10,
        take: 10,
      }),
      db.opportunity.count({ where: filter }),
    ]);
    return { items: rows.map(opportunity), total };
  }
  async summary(query: CrmSearch) {
    const rows = await this.prisma
      .getClient()
      .opportunity.groupBy({
        by: ["stage"],
        where: where(query, false),
        _count: { _all: true },
        _sum: { estimatedAmount: true },
      });
    return STAGES.map((stage) => {
      const row = rows.find((item) => item.stage === stage);
      return {
        stage,
        count: row?._count._all ?? 0,
        estimatedAmount: row?._sum.estimatedAmount?.toFixed(2) ?? "0.00",
      };
    });
  }
  async find(id: string) {
    const row = await this.prisma
      .getClient()
      .opportunity.findUnique({ where: { id } });
    return row ? opportunity(row) : null;
  }
  async create(input: OpportunityData, actor: Actor) {
    return this.prisma.getClient().$transaction(async (db) => {
      const row = await db.opportunity.create({ data: input });
      await db.crmEvent.create({
        data: {
          opportunityId: row.id,
          actorId: actor.id,
          actorName: actor.name,
          action: "created",
          fields: Object.keys(input),
          toStage: "NEW",
        },
      });
      return opportunity(row);
    });
  }
  async update(
    id: string,
    version: number,
    input: OpportunityData,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const current = await db.opportunity.findUnique({ where: { id } });
      if (!current)
        throw new CrmError("NOT_FOUND", "Oportunidade não encontrada");
      if (current.version !== version) throw stale();
      const previous = opportunity(current);
      const fields = (Object.keys(input) as (keyof OpportunityData)[]).filter(
        (key) => previous[key] !== input[key],
      );
      if (!fields.length) return previous;
      const changed = await db.opportunity.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw stale();
      await db.crmEvent.create({
        data: {
          opportunityId: id,
          actorId: actor.id,
          actorName: actor.name,
          action: "updated",
          fields,
        },
      });
      return opportunity(
        await db.opportunity.findUniqueOrThrow({ where: { id } }),
      );
    });
  }
  async transition(
    id: string,
    version: number,
    from: Stage,
    to: Stage,
    reason: string | null,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const closed = to === "WON" || to === "LOST";
      const changed = await db.opportunity.updateMany({
        where: { id, version, stage: from },
        data: {
          stage: to,
          closedAt: closed ? new Date() : null,
          lostReason: to === "LOST" ? reason : null,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw stale();
      await db.crmEvent.create({
        data: {
          opportunityId: id,
          actorId: actor.id,
          actorName: actor.name,
          action: "stage.changed",
          fields: ["stage"],
          fromStage: from,
          toStage: to,
          note: reason,
        },
      });
      return opportunity(
        await db.opportunity.findUniqueOrThrow({ where: { id } }),
      );
    });
  }
  async history(opportunityId: string, page: number) {
    const db = this.prisma.getClient();
    const [items, total] = await db.$transaction([
      db.crmEvent.findMany({
        where: { opportunityId },
        select: {
          id: true,
          actorName: true,
          action: true,
          fields: true,
          fromStage: true,
          toStage: true,
          note: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
        skip: (page - 1) * 10,
      }),
      db.crmEvent.count({ where: { opportunityId } }),
    ]);
    return { items, total };
  }
  async activities(
    opportunityId: string,
    page: number,
    status?: ActivityInput["status"],
  ) {
    const db = this.prisma.getClient();
    const filter = { opportunityId, ...(status ? { status } : {}) };
    const [rows, total] = await db.$transaction([
      db.crmActivity.findMany({
        where: filter,
        orderBy: [{ dueDate: "asc" }, { id: "asc" }],
        take: 10,
        skip: (page - 1) * 10,
      }),
      db.crmActivity.count({ where: filter }),
    ]);
    return { items: rows.map(activity), total };
  }
  async createActivity(
    opportunityId: string,
    input: ActivityData,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const row = await db.crmActivity.create({
        data: {
          ...input,
          opportunityId,
          dueDate: new Date(`${input.dueDate}T00:00:00Z`),
          completedAt: input.status === "DONE" ? new Date() : null,
        },
      });
      await db.crmEvent.create({
        data: {
          opportunityId,
          actorId: actor.id,
          actorName: actor.name,
          action: "activity.created",
          fields: ["activities"],
          note: input.title,
        },
      });
      return activity(row);
    });
  }
  async updateActivity(
    opportunityId: string,
    id: string,
    version: number,
    input: ActivityData,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const current = await db.crmActivity.findFirst({
        where: { id, opportunityId },
      });
      if (!current)
        throw new CrmError(
          "NOT_FOUND",
          "Atividade não encontrada nesta oportunidade",
        );
      if (current.version !== version) throw stale();
      const previous = activity(current);
      const fields = (Object.keys(input) as (keyof ActivityData)[]).filter(
        (key) => previous[key] !== input[key],
      );
      if (!fields.length) return previous;
      const changed = await db.crmActivity.updateMany({
        where: { id, opportunityId, version },
        data: {
          ...input,
          dueDate: new Date(`${input.dueDate}T00:00:00Z`),
          completedAt:
            input.status === "DONE"
              ? (current.completedAt ?? new Date())
              : null,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw stale();
      await db.crmEvent.create({
        data: {
          opportunityId,
          actorId: actor.id,
          actorName: actor.name,
          action: "activity.updated",
          fields,
          note: input.title,
        },
      });
      return activity(
        await db.crmActivity.findUniqueOrThrow({ where: { id } }),
      );
    });
  }
}

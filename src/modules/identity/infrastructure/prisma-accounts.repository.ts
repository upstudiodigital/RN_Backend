import { Inject, Injectable } from "@nestjs/common";
import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type { AccountsRepository } from "../application/accounts.repository";
import {
  AccountError,
  assertAccessChange,
  type AccountInput,
  type AccountUpdate,
  type AccountSearch,
  type AuditSearch,
} from "../domain/accounts";
import type { Prisma } from "../../../generated/prisma/client";

const selectAccount = {
  id: true,
  name: true,
  nickname: true,
  phone: true,
  phoneCountry: true,
  jobTitle: true,
  operationalAvailable: true,
  operationalReason: true,
  photoId: true,
  photoUrl: true,
  email: true,
  role: true,
  employee: true,
  active: true,
  mustChangePassword: true,
  version: true,
  createdAt: true,
} as const;
const revoke = (db: Prisma.TransactionClient, userId: string) =>
  db.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
async function lock(db: Prisma.TransactionClient) {
  await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
}
async function manager(db: Prisma.TransactionClient, actorId: string) {
  const actor = await db.user.findUnique({ where: { id: actorId } });
  if (!actor?.active || actor.role !== "ADMIN" || actor.mustChangePassword)
    throw new AccountError("FORBIDDEN");
}
function mapped(error: unknown): never {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2002"
  )
    throw new AccountError("EMAIL_EXISTS");
  throw error;
}

@Injectable()
export class PrismaAccountsRepository implements AccountsRepository {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments,
  ) {}
  async list(query: AccountSearch) {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { email: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(query.employee !== undefined ? { employee: query.employee } : {}),
      ...(query.active !== undefined ? { active: query.active } : {}),
      ...(query.role ? { role: query.role } : {}),
    };
    const db = this.prisma.getClient();
    const [items, total] = await db.$transaction([
      db.user.findMany({
        where,
        select: selectAccount,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      db.user.count({ where }),
    ]);
    return { items, total };
  }
  async create(actorId: string, input: AccountInput, passwordHash: string) {
    try {
      return await this.prisma.getClient().$transaction(async (db) => {
        await lock(db);
        await manager(db, actorId);
        const user = await db.user.create({
          data: { ...input, passwordHash, mustChangePassword: true },
          select: selectAccount,
        });
        await db.auditEvent.create({
          data: {
            userId: actorId,
            targetUserId: user.id,
            action: "identity.user.created",
            details: { role: input.role },
          },
        });
        return user;
      });
    } catch (error) {
      mapped(error);
    }
  }

  async update(actorId: string, targetId: string, input: AccountUpdate) {
    try {
      return await this.prisma.getClient().$transaction(async (db) => {
        await lock(db);
        await manager(db, actorId);
        const current = await db.user.findUnique({ where: { id: targetId } });
        if (!current || current.deletedAt) throw new AccountError("NOT_FOUND");
        if (current.version !== input.version) throw new AccountError("STALE");
        assertAccessChange(
          actorId,
          current,
          input,
          await db.user.count({ where: { role: "ADMIN", active: true } }),
        );
        const fields = (
          [
            "name",
            "nickname",
            "phone",
            "phoneCountry",
            "jobTitle",
            "operationalAvailable",
            "operationalReason",
            "email",
            "role",
            "active",
            "employee",
          ] as const
        ).filter(
          (field) =>
            input[field] !== undefined && current[field] !== input[field],
        );
        if (!fields.length)
          return db.user.findUniqueOrThrow({
            where: { id: targetId },
            select: selectAccount,
          });
        const user = await db.user.update({
          where: { id: targetId },
          data: {
            name: input.name,
            nickname: input.nickname,
            phone: input.phone,
            phoneCountry: input.phoneCountry,
            jobTitle: input.jobTitle,
            operationalAvailable: input.operationalAvailable,
            operationalReason: input.operationalReason,
            email: input.email,
            role: input.role,
            active: input.active,
            employee: input.employee,
            version: { increment: 1 },
          },
          select: selectAccount,
        });
        if (fields.some((field) => ["email", "role", "active"].includes(field)))
          await revoke(db, targetId);
        await db.auditEvent.create({
          data: {
            userId: actorId,
            targetUserId: targetId,
            action: "identity.user.updated",
            details: {
              fields,
              previousRole: current.role,
              role: input.role,
              active: input.active,
            },
          },
        });
        return user;
      });
    } catch (error) {
      mapped(error);
    }
  }
  async inactivate(actorId: string, targetId: string, version: number) {
    await this.prisma.getClient().$transaction(
      async (db) => {
        await lock(db);
        await manager(db, actorId);
        await db.$queryRaw`SELECT id FROM users WHERE id = ${targetId}::uuid FOR UPDATE`;
        const account = await db.user.findUnique({ where: { id: targetId } });
        if (!account || account.deletedAt) throw new AccountError("NOT_FOUND");
        if (account.version !== version) throw new AccountError("STALE");
        assertAccessChange(
          actorId,
          account,
          { role: account.role, active: false },
          await db.user.count({ where: { role: "ADMIN", active: true } }),
        );
        if (account.photoPublicId)
          await this.cloud.removeUnlinked(account.photoPublicId);
        if (account.wallpaperPublicId)
          await this.cloud.removeUnlinked(account.wallpaperPublicId);
        await db.user.update({
          where: { id: targetId },
          data: {
            active: false,
            deletedAt: new Date(),
            version: { increment: 1 },
            photoId: null,
            photoUrl: null,
            photoPublicId: null,
            wallpaperId: null,
            wallpaperUrl: null,
            wallpaperPublicId: null,
            ...(account.wallpaperPublicId &&
            account.preferences &&
            typeof account.preferences === "object" &&
            !Array.isArray(account.preferences)
              ? {
                  preferences: { ...account.preferences, wallpaper: "default" },
                }
              : {}),
          },
        });
        await revoke(db, targetId);
        await db.auditEvent.create({
          data: {
            userId: actorId,
            targetUserId: targetId,
            action: "identity.user.removed",
          },
        });
      },
      { timeout: 75_000 },
    );
  }
  async resetPassword(
    actorId: string,
    targetId: string,
    version: number,
    passwordHash: string,
  ) {
    await this.prisma.getClient().$transaction(async (db) => {
      await lock(db);
      await manager(db, actorId);
      if (actorId === targetId) throw new AccountError("SELF_ACCESS");
      const user = await db.user.findUnique({ where: { id: targetId } });
      if (!user || user.deletedAt) throw new AccountError("NOT_FOUND");
      if (user.version !== version) throw new AccountError("STALE");
      await db.user.update({
        where: { id: targetId },
        data: {
          passwordHash,
          mustChangePassword: true,
          version: { increment: 1 },
        },
      });
      await revoke(db, targetId);
      await db.auditEvent.create({
        data: {
          userId: actorId,
          targetUserId: targetId,
          action: "identity.password.reset",
        },
      });
    });
  }
  passwordSnapshot(userId: string) {
    return this.prisma
      .getClient()
      .user.findUnique({
        where: { id: userId },
        select: { passwordHash: true, version: true },
      });
  }
  async changePassword(userId: string, version: number, passwordHash: string) {
    await this.prisma.getClient().$transaction(async (db) => {
      await lock(db);
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user?.active) throw new AccountError("FORBIDDEN");
      if (user.version !== version) throw new AccountError("STALE");
      await db.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          mustChangePassword: false,
          version: { increment: 1 },
        },
      });
      await revoke(db, userId);
      await db.auditEvent.create({
        data: {
          userId,
          targetUserId: userId,
          action: "identity.password.changed",
        },
      });
    });
  }
  async audit(query: AuditSearch) {
    const db = this.prisma.getClient();
    const where = query.action ? { action: query.action } : {};
    const [events, total] = await db.$transaction([
      db.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { user: { select: { name: true } } },
      }),
      db.auditEvent.count({ where }),
    ]);
    const targetIds = events.flatMap((event) =>
      event.targetUserId ? [event.targetUserId] : [],
    );
    const targets = await db.user.findMany({
      where: { id: { in: targetIds } },
      select: { id: true, name: true },
    });
    const targetNames = new Map(
      targets.map((target) => [target.id, target.name]),
    );
    return {
      items: events.map(({ user, ...event }) => ({
        ...event,
        actor: user?.name ?? null,
        targetName: event.targetUserId
          ? (targetNames.get(event.targetUserId) ?? null)
          : null,
      })),
      total,
    };
  }
}

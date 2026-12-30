import { CloudinaryDocuments } from "../../shared/infrastructure/cloudinary-documents";
import {
  BadRequestException,
  Body,
  Req,
  ConflictException,
  Controller,
  Delete,
  HttpCode,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { PrismaService } from "../../shared/infrastructure/prisma.service";
import { DatabaseModule } from "../../shared/infrastructure/database.module";
import { RequirePermissions, type SessionRequest } from "../identity/identity.contract";
import {
  objectBody,
  text,
  uuid,
} from "../identity/presentation/account-validation";

const person = { id: true, name: true } as const;
const eligible = {
  employee: true,
  deletedAt: null,
  active: true,
  operationalAvailable: true,
} as const;

@Injectable()
class Teams {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService, @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments) {}

  async directory() {
    const db = this.prisma.getClient();
    const [people, teams] = await db.$transaction([
      db.user.findMany({
        where: eligible,
        select: person,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
      db.team.findMany({
        where: { deletedAt: null, active: true, members: { some: { user: eligible } } },
        select: person,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    ]);
    return { people, teams };
  }

  async list() {
    const db = this.prisma.getClient();
    const [teams, people] = await db.$transaction([
      db.team.findMany({
        where: { deletedAt: null },
        include: {
          members: {
            orderBy: [{ position: "asc" }, { userId: "asc" }],
            select: { leader: true, user: { select: person } },
          },
        },
        orderBy: { name: "asc" },
      }),
      db.user.findMany({
        where: { employee: true, deletedAt: null },
        select: {
          ...person,
          active: true,
          role: true,
          jobTitle: true,
          operationalAvailable: true,
          operationalReason: true,
          photoId: true,
          photoUrl: true,
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    ]);
    return {
      teams: teams.map(({ members, ...team }) => ({
        ...team,
        members: members.map(({ user, leader }) => ({ ...user, leader })),
      })),
      people: people.map(({ photoId, ...person }) => ({
        ...person,
        hasPhoto: photoId !== null,
        photoUrl: this.cloud.deliveryUrl(person.photoUrl),
      })),
    };
  }

  async links(id: string) {
    return this.prisma.getClient().financialRecord.findMany({ where: { teamId: id, archivedAt: null }, select: { id: true, title: true, reference: true, kind: true, dueDate: true }, orderBy: { id: 'asc' } });
  }
  async archive(id: string, body: unknown, actorId: string) {
    const input = objectBody(body ?? {}, ['linkedIds']);
    const acknowledged = Array.isArray(input.linkedIds) ? input.linkedIds.map(value => uuid(text(value, 36))).sort() : [];
    await this.prisma.getClient().$transaction(async db => {
      await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const team = await db.team.findFirst({ where: { id, deletedAt: null } });
      if (!team) throw new NotFoundException('Equipe não encontrada.');
      const records = await db.financialRecord.findMany({ where: { teamId: id, archivedAt: null }, select: { id: true } });
      if (JSON.stringify(records.map(row => row.id).sort()) !== JSON.stringify(acknowledged)) throw new ConflictException('Os vínculos da equipe mudaram. Reabra a confirmação de exclusão.');
      await db.financialRecord.updateMany({ where: { teamId: id }, data: { teamId: null, version: { increment: 1 } } });
      await db.serviceOrder.updateMany({ where: { teamId: id }, data: { teamId: null, version: { increment: 1 } } });
      await db.team.update({ where: { id }, data: { active: false, deletedAt: new Date() } });
      await db.auditEvent.create({ data: { userId: actorId, action: 'team.removed', details: { teamId: id, detachedRecords: records.map(row => row.id) } } });
    });
  }

  async save(id: string | null, body: unknown) {
    const input = objectBody(body, [
      "name",
      "active",
      "memberIds",
      "leaderIds",
    ]);
    const name = text(input.name, 160);
    if (
      typeof input.active !== "boolean" ||
      !Array.isArray(input.memberIds) ||
      !input.memberIds.length ||
      input.memberIds.length > 100
    ) {
      throw new BadRequestException(
        "Informe pelo menos um funcionário e o status da equipe.",
      );
    }
    const active = input.active;
    const ids = [
      ...new Set(input.memberIds.map((member) => uuid(text(member, 36)))),
    ];
    const leaderIds = input.leaderIds ?? [];
    if (!Array.isArray(leaderIds) || leaderIds.length > 1)
      throw new BadRequestException("Selecione no máximo um líder por equipe.");
    const leaders = new Set(leaderIds.map((leader) => uuid(text(leader, 36))));
    if ([...leaders].some((leader) => !ids.includes(leader)))
      throw new BadRequestException("Os líderes devem integrar a equipe.");
    try {
      return await this.prisma.getClient().$transaction(async (db) => {
        await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
        if (
          (await db.user.count({ where: { ...eligible, id: { in: ids } } })) !==
          ids.length
        ) {
          throw new BadRequestException(
            "Selecione apenas funcionários ativos.",
          );
        }
        if (id && !await db.team.count({ where: { id, deletedAt: null } })) throw new NotFoundException('Equipe não encontrada.');
        const members = {
          createMany: {
            data: ids.map((userId, position) => ({
              userId,
              position,
              leader: leaders.has(userId),
            })),
          },
        };
        if (!id) {
          const [available] = await db.$queryRaw<Array<{ code: string }>>`
            SELECT '#' || lpad(number::text, 4, '0') AS code
            FROM generate_series(1, 9999) AS series(number)
            WHERE NOT EXISTS (SELECT 1 FROM teams WHERE teams.code = '#' || lpad(number::text, 4, '0'))
            ORDER BY number LIMIT 1`;
          if (!available)
            throw new ConflictException(
              "Não há códigos de equipe disponíveis.",
            );
          return db.team.create({
            data: { name, active, members, code: available.code },
          });
        }
        return db.team.update({
          where: { id },
          data: { name, active, members: { deleteMany: {}, ...members } },
        });
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error) {
        if (error.code === "P2002")
          throw new ConflictException("Já existe uma equipe com esse nome.");
        if (error.code === "P2025")
          throw new NotFoundException("Equipe não encontrada.");
      }
      throw error;
    }
  }
}

@Controller("identity/teams")
@RequirePermissions("users:manage")
class TeamsController {
  constructor(@Inject(Teams) private readonly teams: Teams) {}
  @Get() list() {
    return this.teams.list();
  }
  @Post() create(@Body() body: unknown) {
    return this.teams.save(null, body);
  }
  @Get(':id/links') links(@Param('id') id: string) { return this.teams.links(uuid(id)); }
  @Delete(":id")
  @HttpCode(204)
  archive(@Param("id") id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    return this.teams.archive(uuid(id), body, request.identity!.user.id);
  }

  @Put(":id") update(@Param("id") id: string, @Body() body: unknown) {
    return this.teams.save(uuid(id), body);
  }
}

@Controller("planning/assignment-options")
@RequirePermissions("quotations:write")
class AssignmentOptionsController {
  constructor(@Inject(Teams) private readonly teams: Teams) {}
  @Get() directory() {
    return this.teams.directory();
  }
}

@Module({
  imports: [DatabaseModule],
  providers: [Teams, CloudinaryDocuments],
  controllers: [TeamsController, AssignmentOptionsController],
})
export class TeamsModule {}

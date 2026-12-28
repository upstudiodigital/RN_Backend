import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
import { RequirePermissions } from "../identity/identity.contract";
import {
  objectBody,
  text,
  uuid,
} from "../identity/presentation/account-validation";

const person = { id: true, name: true } as const;
const eligible = { employee: true, active: true } as const;

@Injectable()
class Teams {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async directory() {
    const db = this.prisma.getClient();
    const [people, teams] = await db.$transaction([
      db.user.findMany({
        where: eligible,
        select: person,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
      db.team.findMany({
        where: { active: true, members: { some: { user: eligible } } },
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
        include: { members: { select: { user: { select: person } } } },
        orderBy: { name: "asc" },
      }),
      db.user.findMany({
        where: eligible,
        select: person,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    ]);
    return {
      teams: teams.map(({ members, ...team }) => ({
        ...team,
        members: members.map(({ user }) => user),
      })),
      people,
    };
  }

  async save(id: string | null, body: unknown) {
    const input = objectBody(body, ["name", "active", "memberIds"]);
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
        const members = {
          createMany: { data: ids.map((userId) => ({ userId })) },
        };
        if (!id) return db.team.create({ data: { name, active, members } });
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
  providers: [Teams],
  controllers: [TeamsController, AssignmentOptionsController],
})
export class TeamsModule {}

import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseFilters,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ManageAccounts } from "../application/manage-accounts";
import { RequirePermissions } from "./auth-policy";
import { AccountExceptionFilter } from "./account-exception.filter";
import {
  email,
  objectBody,
  pagination,
  password,
  role,
  text,
  uuid,
  version,
} from "./account-validation";
import type { SessionRequest } from "./session-request";

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || (typeof value === "string" && !value.trim()))
    return null;
  return text(value, max);
}

function employeeFlag(
  userType: unknown,
  legacyEmployee: unknown,
): boolean | undefined {
  if (userType !== undefined) {
    if (userType !== "employee" && userType !== "standard")
      throw new BadRequestException("Tipo de usuário inválido");
    return userType === "employee";
  }
  if (legacyEmployee !== undefined && typeof legacyEmployee !== "boolean")
    throw new BadRequestException("Tipo de usuário inválido");
  return legacyEmployee;
}

function availability(input: Record<string, unknown>) {
  if (input.operationalAvailable === undefined) return {};
  if (typeof input.operationalAvailable !== "boolean")
    throw new BadRequestException("Disponibilidade inválida.");
  const reason = optionalText(input.operationalReason, 200);
  if (!input.operationalAvailable && !reason)
    throw new BadRequestException("Informe o motivo da indisponibilidade.");
  return {
    operationalAvailable: input.operationalAvailable,
    operationalReason: input.operationalAvailable ? null : reason,
  };
}

function withUserType<T extends { employee?: boolean; photoId?: unknown }>(
  account: T,
) {
  const { photoId, ...details } = account;
  return {
    ...details,
    hasPhoto: photoId != null,
    userType: account.employee ? "employee" : "standard",
  };
}

@Controller("identity/users")
@RequirePermissions("users:manage")
@UseFilters(AccountExceptionFilter)
export class AccountsController {
  constructor(
    @Inject(ManageAccounts) private readonly accounts: ManageAccounts,
    @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments,
  ) {}

  private present<T extends { employee?: boolean; photoId?: unknown; photoUrl?: string | null }>(account: T) {
    return { ...withUserType(account), photoUrl: this.cloud.deliveryUrl(account.photoUrl) };
  }

  @Get()
  async list(@Query() query: Record<string, unknown>) {
    const pages = pagination(query);
    if (
      query.active !== undefined &&
      !["true", "false"].includes(query.active as string)
    )
      throw new BadRequestException("Filtro de status inválido");
    if (
      query.employee !== undefined &&
      query.employee !== "true" &&
      query.employee !== "false"
    )
      throw new BadRequestException("Filtro de funcionário inválido");
    const result = await this.accounts.list({
      ...pages,
      ...(query.employee === undefined
        ? {}
        : { employee: query.employee === "true" }),
      search:
        query.search === undefined || query.search === ""
          ? ""
          : text(query.search, 160),
      ...(query.active === undefined
        ? {}
        : { active: query.active === "true" }),
      ...(query.role === undefined ? {} : { role: role(query.role) }),
    });
    return { ...result, items: result.items.map(account => this.present(account)) };
  }
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(@Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, [
      "name",
      "nickname",
      "phone",
      "phoneCountry",
      "jobTitle",
      "operationalAvailable",
      "operationalReason",
      "email",
      "role",
      "password",
      "employee",
      "userType",
    ]);
    const selectedRole = role(input.role);
    return this.present(
      await this.accounts.create(
        request.identity!.user.id,
        {
          name: text(input.name, 160),
          nickname: optionalText(input.nickname, 60),
          ...accountPhone(input),
          jobTitle: optionalText(input.jobTitle, 120),
          ...availability(input),
          email: selectedRole === "EMPLOYEE" && !input.email ? null : email(input.email),
          role: selectedRole,
          employee: employeeFlag(input.userType, input.employee),
        },
        selectedRole === "EMPLOYEE" && !input.password ? randomUUID() : password(input.password),
      ),
    );
  }

  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    const input = objectBody(body, [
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
      "version",
      "employee",
      "userType",
    ]);
    if (typeof input.active !== "boolean")
      throw new BadRequestException("Status inválido");
    const selectedRole = role(input.role);
    return this.present(
      await this.accounts.update(request.identity!.user.id, uuid(id), {
        name: text(input.name, 160),
        nickname: optionalText(input.nickname, 60),
          ...accountPhone(input),
        jobTitle: optionalText(input.jobTitle, 120),
        ...availability(input),
        email: selectedRole === "EMPLOYEE" && !input.email ? null : email(input.email),
        role: selectedRole,
        active: input.active,
        employee: employeeFlag(input.userType, input.employee),
        version: version(input.version),
      }),
    );
  }
  @Delete(":id")
  @HttpCode(204)
  inactivate(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    const input = objectBody(body, ["version"]);
    return this.accounts.inactivate(
      request.identity!.user.id,
      uuid(id),
      version(input.version),
    );
  }

  @Post(":id/reset-password")
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  reset(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    const input = objectBody(body, ["password", "version"]);
    return this.accounts.resetPassword(
      request.identity!.user.id,
      uuid(id),
      version(input.version),
      password(input.password),
    );
  }
}

@Controller("identity/audit")
@RequirePermissions("audit:read")
export class AuditController {
  constructor(
    @Inject(ManageAccounts) private readonly accounts: ManageAccounts,
  ) {}
  @Get()
  list(@Query() query: Record<string, unknown>) {
    if (
      query.action !== undefined &&
      (typeof query.action !== "string" ||
        !/^identity\.[a-z.]{1,70}$/.test(query.action))
    )
      throw new BadRequestException("Filtro de evento inválido");
    return this.accounts.audit({
      ...pagination(query),
      ...(query.action === undefined ? {} : { action: query.action as string }),
    });
  }
}

function accountPhone(input: Record<string, unknown>) {
  if (input.phone === undefined && input.phoneCountry === undefined) return {};
  const phoneCountry = input.phoneCountry ?? '55';
  if (typeof phoneCountry !== 'string' || !/^[1-9][0-9]{0,2}$/.test(phoneCountry))
    throw new BadRequestException('DDI inválido');
  const phone = optionalText(input.phone, 30)?.replace(/[\s()+.-]/g, '') || null;
  if (phone && (!/^[0-9]{6,14}$/.test(phone) || phone.length + phoneCountry.length > 15))
    throw new BadRequestException('Telefone inválido. Informe o número com DDD.');
  return { phone, phoneCountry };
}

import {
  Body,
  Catch,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Response } from "express";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { ManageCrm } from "../application/manage-crm";
import {
  ACTIVITY_STATUSES,
  CrmError,
  STAGES,
  type CrmSearch,
} from "../domain/crm";
import { enumeration, id, object, text, version } from "../domain/validation";
@Catch(CrmError)
class CrmExceptionFilter implements ExceptionFilter {
  catch(error: CrmError, host: ArgumentsHost) {
    const status =
      error.code === "NOT_FOUND" ? 404 : error.code === "STALE" ? 409 : 400;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({
        statusCode: status,
        code: error.code,
        message: error.message,
        field: error.field,
      });
  }
}
function page(value: unknown) {
  if (value === undefined) return 1;
  if (typeof value !== "string" || !/^[1-9]\d{0,3}$/.test(value))
    throw new CrmError("INVALID", "Página inválida");
  return Number(value);
}
function search(query: Record<string, unknown>): CrmSearch {
  if (
    Object.keys(query).some(
      (key) => !["page", "search", "stage", "ownerId"].includes(key),
    )
  )
    throw new CrmError("INVALID", "Filtros inválidos");
  return {
    page: page(query.page),
    search: text(query.search, 160, "a busca") ?? "",
    ...(query.stage
      ? { stage: enumeration(query.stage, STAGES, "a etapa") }
      : {}),
    ...(query.ownerId ? { ownerId: id(query.ownerId) } : {}),
  };
}
const actor = (request: SessionRequest) => ({
  id: request.identity!.user.id,
  name: request.identity!.user.name,
});
@Controller("crm")
@RequirePermissions("crm:read")
@UseFilters(CrmExceptionFilter)
export class CrmController {
  constructor(@Inject(ManageCrm) private readonly crm: ManageCrm) {}
  @Get("owners")
  owners() {
    return this.crm.ownerOptions();
  }
  @Get("customers")
  customers(@Query("search") search: unknown) {
    return this.crm.customerOptions(text(search, 160, "a busca") ?? "");
  }
  @Get("summary")
  summary(@Query() query: Record<string, unknown>) {
    return this.crm.summary(search(query));
  }
  @Get("opportunities")
  list(@Query() query: Record<string, unknown>) {
    return this.crm.list(search(query));
  }
  @Get("opportunities/:id")
  get(@Param("id") opportunityId: string) {
    return this.crm.get(id(opportunityId));
  }
  @Post("opportunities")
  @RequirePermissions("crm:write")
  create(@Body() body: unknown, @Req() request: SessionRequest) {
    return this.crm.create(body, actor(request));
  }
  @Put("opportunities/:id")
  @RequirePermissions("crm:write")
  update(
    @Param("id") opportunityId: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    return this.crm.update(
      id(opportunityId),
      version((body as { version?: unknown } | null)?.version),
      body,
      actor(request),
    );
  }
  @Patch("opportunities/:id/stage")
  @RequirePermissions("crm:write")
  stage(
    @Param("id") opportunityId: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    const input = object(body, ["version", "stage", "reason"]);
    return this.crm.transition(
      id(opportunityId),
      version(input.version),
      enumeration(input.stage, STAGES, "a etapa"),
      text(input.reason, 500, "o motivo"),
      actor(request),
    );
  }
  @Get("opportunities/:id/history")
  history(
    @Param("id") opportunityId: string,
    @Query("page") currentPage: unknown,
  ) {
    return this.crm.history(id(opportunityId), page(currentPage));
  }
  @Get("opportunities/:id/activities")
  activities(
    @Param("id") opportunityId: string,
    @Query("page") currentPage: unknown,
    @Query("status") status: unknown,
  ) {
    return this.crm.activities(
      id(opportunityId),
      page(currentPage),
      status === undefined
        ? undefined
        : enumeration(status, ACTIVITY_STATUSES, "a situação"),
    );
  }
  @Post("opportunities/:id/activities")
  @RequirePermissions("crm:write")
  createActivity(
    @Param("id") opportunityId: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    return this.crm.createActivity(id(opportunityId), body, actor(request));
  }
  @Put("opportunities/:id/activities/:activityId")
  @RequirePermissions("crm:write")
  updateActivity(
    @Param("id") opportunityId: string,
    @Param("activityId") activityId: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    return this.crm.updateActivity(
      id(opportunityId),
      id(activityId),
      version((body as { version?: unknown } | null)?.version),
      body,
      actor(request),
    );
  }
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Put,
  Req,
} from "@nestjs/common";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { FinancialResources } from "../infrastructure/financial-resources";
import { BadRequestException } from "@nestjs/common";
import {
  objectBody,
  text,
  uuid,
  version,
} from "../../identity/presentation/account-validation";

function calendarDate(input: unknown) {
  if (
    typeof input !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input) ||
    input.startsWith("0000")
  ) {
    throw new BadRequestException("Informe uma data válida para a reserva.");
  }
  const date = new Date(input + "T00:00:00.000Z");
  if (
    !Number.isFinite(date.valueOf()) ||
    date.toISOString().slice(0, 10) !== input
  ) {
    throw new BadRequestException("Informe uma data válida para a reserva.");
  }
  return date;
}

@Controller(["financial/records/:id/resources", "service-orders/:id/resources"])
@RequirePermissions("financial:read")
export class FinancialResourcesController {
  constructor(
    @Inject(FinancialResources) private readonly resources: FinancialResources,
  ) {}

  @Get()
  get(@Param("id") id: string, @Req() request: SessionRequest) {
    return request.originalUrl.includes("/service-orders/") ? this.resources.getOrder(uuid(id)) : this.resources.get(uuid(id));
  }

  @Put()
  @HttpCode(204)
  @RequirePermissions("financial:write")
  async save(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    const input = objectBody(body, ["version", "teamId", "reservations"]);
    const teamId =
      input.teamId == null
        ? input.teamId
        : uuid(text(input.teamId, 36)).toLowerCase();
    if (input.reservations === undefined && teamId === undefined)
      throw new BadRequestException("Informe os vínculos.");
    let reservations;
    if (input.reservations !== undefined) {
      if (!Array.isArray(input.reservations) || input.reservations.length > 100)
        throw new BadRequestException("Informe até 100 equipamentos.");
      reservations = input.reservations.map((value) => {
        const row = objectBody(value, ["assetId", "startDate", "endDate"]);
        const assetId = uuid(text(row.assetId, 36)).toLowerCase();
        const startDate = calendarDate(row.startDate);
        const endDate = calendarDate(row.endDate);
        if (startDate > endDate)
          throw new BadRequestException(
            "O início da reserva deve ser anterior ou igual ao fim.",
          );
        return { assetId, startDate, endDate };
      });
      if (
        new Set(reservations.map(({ assetId }) => assetId)).size !==
        reservations.length
      ) {
        throw new BadRequestException(
          "Selecione cada equipamento uma única vez.",
        );
      }
    }
    await (request.originalUrl.includes("/service-orders/") ? this.resources.saveOrder.bind(this.resources) : this.resources.save.bind(this.resources))(uuid(id), request.identity!.user.id, {
      version: version(input.version),
      teamId,
      reservations,
    });
  }
}

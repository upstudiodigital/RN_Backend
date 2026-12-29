import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Query,
  Req,
  UseFilters,
} from "@nestjs/common";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { pagination } from "../../identity/presentation/account-validation";
import {
  date,
  oneOf,
  QuoteError,
  text,
  uuid,
  version,
} from "../../quotations/domain/quotation";
import { FinancialFilter } from "./financial.controller";
import { Payables, payableFilters } from "../infrastructure/payables";

@Controller("financial/payables")
@RequirePermissions("financial:read")
@UseFilters(FinancialFilter)
export class PayablesController {
  constructor(@Inject(Payables) private readonly payables: Payables) {}

  @Get()
  list(@Query() query: Record<string, unknown>) {
    const from = query.from ? date(query.from) : null;
    const to = query.to ? date(query.to) : null;
    if (from && to && from > to)
      throw new QuoteError("INVALID", "Selecione um período válido.");
    return this.payables.list({
      from,
      to,
      status: oneOf(query.status ?? "all", payableFilters),
      page: pagination(query).page,
      search: text(query.search, 160, "a busca"),
    });
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("financial:write")
  archive(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    return this.payables.archive(
      uuid(id),
      version((body as { version?: unknown })?.version),
      request.identity!.user.id,
    );
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseFilters,
} from "@nestjs/common";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { text, uuid, version } from "../../quotations/domain/quotation";
import { pagination } from "../../identity/presentation/account-validation";
import { FinancialFilter } from "./financial.controller";
import { orderInput } from "../domain/service-order";
import { ServiceOrders } from "../infrastructure/service-orders";

@Controller("service-orders")
@RequirePermissions("financial:read")
@UseFilters(FinancialFilter)
export class ServiceOrdersController {
  constructor(@Inject(ServiceOrders) private readonly orders: ServiceOrders) {}

  @Get()
  list(@Query() query: Record<string, unknown>) {
    return this.orders.list(
      pagination(query).page,
      text(query.search, 160, "a busca"),
      ["open", "in_progress", "completed", "canceled"].includes(String(query.status)) ? String(query.status) : "",
    );
  }

  @Get("options")
  options() {
    return this.orders.options();
  }

  @Get(":id/history")
  history(@Param("id") id: string) {
    return this.orders.history(uuid(id));
  }

  @Post('from-origin/:id')
  @RequirePermissions('financial:write')
  fromOrigin(@Param('id') id: string, @Req() request: SessionRequest) { return this.orders.ensureForOrigin(uuid(id), request.identity!.user.id); }

  @Post()
  @RequirePermissions("financial:write")
  create(@Body() body: unknown, @Req() request: SessionRequest) {
    return this.orders.save(
      null,
      0,
      orderInput(body),
      request.identity!.user.id,
    );
  }

  @Put(":id")
  @RequirePermissions("financial:write")
  update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    const revision = version((body as { version?: unknown })?.version);
    return this.orders.save(
      uuid(id),
      revision,
      orderInput(body),
      request.identity!.user.id,
    );
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("financial:write")
  archive(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() request: SessionRequest,
  ) {
    return this.orders.archive(
      uuid(id),
      version((body as { version?: unknown })?.version),
      request.identity!.user.id,
    );
  }
}

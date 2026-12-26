import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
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
import { ManageInventory } from "../application/manage-inventory";
import { InventoryError } from "../domain/inventory";
import { text, uuid } from "../../identity/presentation/account-validation";

const page = (value: unknown) => {
  if (value === undefined) return 1;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > 100000)
    throw new InventoryError("INVALID", "Página inválida.");
  return n;
};
const version = (value: unknown) => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new InventoryError("INVALID", "Versão inválida.");
  return value;
};
@Catch(InventoryError)
export class InventoryExceptionFilter implements ExceptionFilter {
  catch(error: InventoryError, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse()
      .status(
        error.code === "STALE" ? 409 : error.code === "NOT_FOUND" ? 404 : 400,
      )
      .json({ message: error.message, code: error.code });
  }
}
@Controller("inventory")
@RequirePermissions("inventory:read")
@UseFilters(InventoryExceptionFilter)
export class InventoryController {
  constructor(@Inject(ManageInventory) private inventory: ManageInventory) {}
  @Get() list(
    @Query("page") p: unknown,
    @Query("search") s: unknown,
    @Query("category") c: unknown,
  ) {
    return this.inventory.list(
      page(p),
      s == null || s === "" ? "" : text(s, 160),
      c === "equipment" ? "equipment" : c === "fleet" ? "fleet" : "all",
    );
  }
  @Get("options") options() {
    return this.inventory.options();
  }
  @Get(":id/history") history(@Param("id") id: string) {
    return this.inventory.history(uuid(id));
  }
  @Post() @RequirePermissions("inventory:write") create(
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    return this.inventory.save(null, 0, body, {
      id: r.identity!.user.id,
      name: r.identity!.user.name,
    });
  }
  @Put(":id") @RequirePermissions("inventory:write") update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    return this.inventory.save(
      uuid(id),
      version((body as { version?: unknown })?.version),
      body,
      { id: r.identity!.user.id, name: r.identity!.user.name },
    );
  }
}

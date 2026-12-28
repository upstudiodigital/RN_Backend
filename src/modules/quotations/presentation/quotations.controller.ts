import { contractPdf } from '../infrastructure/contract-pdf';
import {
  Body,
  Catch,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Response } from "express";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { ManageQuotations } from "../application/manage-quotations";
import {
  QuoteError,
  STATUSES,
  object,
  oneOf,
  text,
  uuid,
  version,
  type QuoteSearch,
} from "../domain/quotation";
import { proposalPdf } from "../infrastructure/proposal-pdf";
@Catch(QuoteError)
class QuoteExceptionFilter implements ExceptionFilter {
  catch(error: QuoteError, host: ArgumentsHost) {
    const status =
      error.code === "NOT_FOUND" ? 404 : error.code === "STALE" ? 409 : 400;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ statusCode: status, message: error.message, code: error.code });
  }
}
const page = (value: unknown) => {
  if (value === undefined) return 1;
  if (typeof value !== "string" || !/^[1-9]\d{0,3}$/.test(value))
    throw new QuoteError("INVALID", "Página inválida");
  return Number(value);
};
const actor = (r: SessionRequest) => ({
  id: r.identity!.user.id,
  name: r.identity!.user.name,
});
@Controller("quotations")
@RequirePermissions("quotations:read")
@UseFilters(QuoteExceptionFilter)
export class QuotationsController {
  constructor(
    @Inject(ManageQuotations) private readonly quotes: ManageQuotations,
  ) {}
  @Post("preview") @RequirePermissions("quotations:write") preview(
    @Body() body: unknown,
  ) {
    return this.quotes.preview(body);
  }
  @Get("catalog") catalog(
    @Query("page") current: unknown,
    @Query("search") search: unknown,
    @Query("activeOnly") active: unknown,
  ) {
    if (active !== undefined && active !== "true" && active !== "false")
      throw new QuoteError("INVALID", "Filtro inválido");
    return this.quotes.catalog(
      page(current),
      text(search, 160, "a busca"),
      active === "true",
    );
  }
  @Post("catalog") @RequirePermissions("quotations:write") createItem(
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    return this.quotes.catalogSave(null, 0, body, actor(r));
  }
  @Put("catalog/:id") @RequirePermissions("quotations:write") updateItem(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    return this.quotes.catalogSave(
      uuid(id),
      version((body as { version?: unknown })?.version),
      body,
      actor(r),
    );
  }
  @Get("customers") customers(@Query("search") search: unknown) {
    return this.quotes.customerOptions(text(search, 160, "a busca"));
  }
  @Get("opportunities") opportunities(@Query("partyId") partyId: unknown) {
    return this.quotes.opportunityOptions(uuid(partyId));
  }
  @Get() list(@Query() query: Record<string, unknown>) {
    object(query, ["page", "search", "status", "opportunityId", "partyId"]);
    const filter: QuoteSearch = {
      ...(query.partyId ? { partyId: uuid(query.partyId) } : {}),
      page: page(query.page),
      search: text(query.search, 160, "a busca"),
      ...(query.status ? { status: oneOf(query.status, STATUSES) } : {}),
      ...(query.opportunityId
        ? { opportunityId: uuid(query.opportunityId) }
        : {}),
    };
    return this.quotes.list(filter);
  }
  @Get(":id") get(@Param("id") id: string) {
    return this.quotes.get(uuid(id));
  }
  @Delete(':id') @RequirePermissions('quotations:write') remove(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    const input = object(body, ['version']);
    return this.quotes.remove(uuid(id), version(input.version), actor(r));
  }
  @Get(":id/history") history(
    @Param("id") id: string,
    @Query("page") current: unknown,
  ) {
    return this.quotes.history(uuid(id), page(current));
  }
  @Post() @RequirePermissions("quotations:write") create(
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    return this.quotes.save(null, 0, body, actor(r));
  }
  @Put(":id") @RequirePermissions("quotations:write") revise(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    return this.quotes.save(
      uuid(id),
      version((body as { version?: unknown })?.version),
      body,
      actor(r),
    );
  }
  @Patch(":id/status") @RequirePermissions("quotations:write") status(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    const input = object(body, ["version", "status", "note"]);
    const to = oneOf(input.status, STATUSES);
    if (to === "APPROVED")
      throw new QuoteError(
        "INVALID",
        "Use a aprovação interna do administrador",
      );
    return this.quotes.transition(
      uuid(id),
      version(input.version),
      to,
      text(input.note, 500, "o motivo/referência"),
      actor(r),
    );
  }
  @Post(":id/approve") @RequirePermissions("quotations:approve") approve(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() r: SessionRequest,
  ) {
    const input = object(body, ["version", "note"]);
    return this.quotes.transition(
      uuid(id),
      version(input.version),
      "APPROVED",
      text(input.note, 500, "a observação"),
      actor(r),
    );
  }
  @Get(':id/contract') @RequirePermissions('quotations:write') contract(@Param('id') id:string) {
    return this.quotes.contract(uuid(id),{document:process.env.RN_COMPANY_DOCUMENT,address:process.env.RN_COMPANY_ADDRESS});
  }
  @Get(':id/contract/pdf') @RequirePermissions('quotations:write') async contractPdf(@Param('id') id:string,@Res() response:Response) {
    const draft=await this.quotes.contract(uuid(id),{document:process.env.RN_COMPANY_DOCUMENT,address:process.env.RN_COMPANY_ADDRESS});
    const buffer=await contractPdf(draft);
    response.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="RN-Contrato-${draft.number}-r${draft.revision}.pdf"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).send(buffer);
  }
  @Get(":id/revisions/:revision/pdf") async pdf(
    @Param("id") id: string,
    @Param("revision") revision: string,
    @Res() response: Response,
  ) {
    const data = await this.quotes.proposal(uuid(id), page(revision));
    const buffer = await proposalPdf(data.quote, data.revision);
    response
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="RN-Orcamento-${data.quote.number}-r${data.revision.revision}.pdf"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(buffer);
  }
}

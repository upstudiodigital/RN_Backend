import {
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Query,
  Req,
  Res,
  UseFilters,
} from "@nestjs/common";
import type { Response } from "express";
import {
  RequirePermissions,
  type SessionRequest,
} from "../../identity/identity.contract";
import { date, oneOf, QuoteError } from "../../quotations/domain/quotation";
import { FinancialFilter } from "./financial.controller";
import { Reports } from "../infrastructure/reports";

const areas = [
  "sales",
  "contracts",
  "quotes",
  "procurement",
  "invoices",
] as const;
const inclusiveEnd = (value: string) => {
  const end = new Date(value);
  end.setUTCDate(end.getUTCDate() + 1);
  return end.toISOString().slice(0, 10);
};
function reportPeriod(query: Record<string, unknown>) {
  const from = date(query.from);
  const to = date(query.to);
  const span = new Date(to).valueOf() - new Date(from).valueOf();
  if (span < 0 || span > 731 * 86400000)
    throw new QuoteError("INVALID", "Selecione um período de até dois anos.");
  return { from, end: inclusiveEnd(to) };
}

@Controller("reports")
@RequirePermissions("admin:access")
@UseFilters(FinancialFilter)
export class ReportsController {
  constructor(@Inject(Reports) private readonly reports: Reports) {}

  @Get("bi")
  bi(@Query() query: Record<string, unknown>, @Req() request: SessionRequest) {
    const area = oneOf(query.area, areas);
    const permission = area === "quotes" ? "quotations:read" : "financial:read";
    if (!request.identity!.user.permissions.includes(permission))
      throw new ForbiddenException("Acesso não permitido.");
    const { from, end } = reportPeriod(query);
    return this.reports.breakdown(area, from, end);
  }

  @Get("sales")
  @RequirePermissions("financial:read")
  sales(@Query() query: Record<string, unknown>) {
    const { from, end } = reportPeriod(query);
    return this.reports.sales(from, end);
  }

  @Get("sales/pdf")
  @RequirePermissions("financial:read")
  async export(
    @Query() query: Record<string, unknown>,
    @Res() response: Response,
  ) {
    const { from, end } = reportPeriod(query);
    const report = await this.reports.sales(from, end);
    const { default: Pdf } = await import("pdfkit");
    const doc = new Pdf({ margin: 48, size: "A4" });
    response.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="vendas-rn.pdf"',
      "Cache-Control": "no-store",
    });
    doc.pipe(response);
    doc.fontSize(18).text("Relatório de Vendas — RN").moveDown();
    doc.fontSize(11).text(`Período: ${query.from} a ${query.to}`);
    doc.text(`Vendas: ${report.count} · Valor total: R$ ${report.total}`);
    doc.text(
      `Recebido informado: R$ ${report.received ?? "—"} · Pendente apurado: R$ ${report.pending ?? "—"}`,
    );
    doc.text(
      `Cancelados: R$ ${report.canceled} · Vendas sem recebimento informado: ${report.unknownReceipts}`,
    );
    doc
      .text(`Assinados sem data e fora do relatório: ${report.undated}`)
      .moveDown();
    for (const month of report.months)
      doc.text(`${month.label} · ${month.count} venda(s) · R$ ${month.amount}`);
    doc.moveDown();
    for (const entry of report.entries) {
      doc.text(
        `${entry.day} · ${entry.kind === "contract" ? "Contrato" : "Licitação"} · ${entry.title}`,
      );
      doc.text(
        `${entry.status === "canceled" ? "Cancelado" : "Assinado"} · R$ ${entry.amount ?? "—"}\n`,
      );
    }
    doc.end();
  }
}

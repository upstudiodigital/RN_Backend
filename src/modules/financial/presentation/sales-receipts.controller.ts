import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
} from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { RequirePermissions } from "../../identity/identity.contract";
import {
  objectBody,
  uuid,
} from "../../identity/presentation/account-validation";

@Controller("financial/records/:id/receipts")
@RequirePermissions("financial:read")
export class SalesReceiptsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async list(@Param("id") id: string) {
    const rows = await this.prisma.getClient().salesReceipt.findMany({
      where: { recordId: uuid(id) },
      orderBy: [{ paidOn: "desc" }, { id: "asc" }],
    });
    return rows.map((row) => ({
      ...row,
      paidOn: row.paidOn.toISOString().slice(0, 10),
    }));
  }

  @Post()
  @RequirePermissions("financial:write")
  async create(@Param("id") id: string, @Body() raw: unknown) {
    const recordId = uuid(id);
    const { amount, fee, method, paidOn } = objectBody(raw, [
      "amount",
      "fee",
      "method",
      "paidOn",
    ]);
    if (typeof paidOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn))
      throw new BadRequestException("Informe a data do recebimento.");
    const date = new Date(paidOn + "T00:00:00Z");
    if (
      !Number.isFinite(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== paidOn ||
      paidOn >
        new Date().toLocaleDateString("sv-SE", {
          timeZone: "America/Sao_Paulo",
        })
    ) {
      throw new BadRequestException("Data de recebimento inválida.");
    }
    if (
      typeof method !== "string" ||
      !["pix", "cash", "card", "transfer", "boleto", "other"].includes(method)
    )
      throw new BadRequestException("Selecione o meio de pagamento.");
    if (
      typeof amount !== "string" ||
      typeof fee !== "string" ||
      !/^\d{1,13}\.\d{2}$/.test(amount) ||
      !/^\d{1,13}\.\d{2}$/.test(fee) ||
      BigInt(amount.replace(".", "")) <= 0n ||
      BigInt(fee.replace(".", "")) > BigInt(amount.replace(".", ""))
    ) {
      throw new BadRequestException("Informe o valor bruto e uma taxa válida.");
    }
    const db = this.prisma.getClient();
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM financial_records WHERE id = ${recordId}::uuid FOR UPDATE`;
      const record = await tx.financialRecord.findFirst({
        where: {
          id: recordId,
          kind: { in: ["contract", "procurement"] },
          archivedAt: null,
        },
      });
      if (!record) throw new NotFoundException("Venda não encontrada.");
      if (record.status !== "signed" || !record.amount)
        throw new BadRequestException(
          "Registre recebimentos em uma venda assinada com valor informado.",
        );
      const totals = await tx.salesReceipt.aggregate({
        where: { recordId },
        _sum: { amount: true },
      });
      const recorded = totals._sum.amount?.toFixed(2) ?? "0.00";
      if (
        BigInt(recorded.replace(".", "")) + BigInt(amount.replace(".", "")) >
        BigInt(record.amount.toFixed(2).replace(".", ""))
      ) {
        throw new BadRequestException(
          "O total dos recebimentos excede o valor da venda.",
        );
      }
      return tx.salesReceipt.create({
        data: { recordId, amount, fee, method, paidOn: date },
      });
    });
  }
}

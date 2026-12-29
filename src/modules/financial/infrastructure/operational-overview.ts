import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";

@Injectable()
export class OperationalOverview {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async read(permissions: readonly string[]) {
    const db = this.prisma.getClient();
    const today = new Date(
      new Date().toLocaleDateString("sv-SE", {
        timeZone: "America/Sao_Paulo",
      }) + "T00:00:00Z",
    );
    const deadline = new Date(today);
    deadline.setUTCDate(deadline.getUTCDate() + 30);
    const canReadFinancial = permissions.includes("financial:read");
    const [quotations, orders, signed, ongoing, due, pending] =
      await Promise.all([
        permissions.includes("quotations:read") ? db.quotation.count() : null,
        canReadFinancial
          ? db.serviceOrder.count({
              where: {
                archivedAt: null,
                status: { in: ["open", "in_progress"] },
              },
            })
          : null,
        canReadFinancial
          ? db.financialRecord.count({
              where: { kind: "contract", status: "signed" },
            })
          : null,
        canReadFinancial
          ? db.financialRecord.count({
              where: { kind: "procurement", status: "active" },
            })
          : null,
        canReadFinancial
          ? db.financialRecord.count({
              where: {
                kind: "contract",
                status: { in: ["active", "approved", "signed", "review"] },
                dueDate: { gte: today, lte: deadline },
              },
            })
          : null,
        canReadFinancial
          ? db.financialRecord.count({
              where: {
                kind: "procurement",
                OR: [
                  { status: "review" },
                  {
                    status: { in: ["draft", "active"] },
                    dueDate: { gte: today, lte: deadline },
                  },
                ],
              },
            })
          : null,
      ]);
    return {
      quotations,
      openServiceOrders: orders,
      signedContracts: signed,
      ongoingProcurements: ongoing,
      contractsDueSoon: due,
      procurementsPending: pending,
    };
  }
}

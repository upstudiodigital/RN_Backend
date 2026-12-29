import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import type { Prisma } from "../../../generated/prisma/client";

export type ReportArea =
  | "sales"
  | "contracts"
  | "quotes"
  | "procurement"
  | "invoices";
type ReportEntry = {
  id: string;
  title: string;
  day: string;
  kind: string;
  status: string;
  amount: string | null;
  received: string | null;
};
function cents(value: string | null) {
  return BigInt((value ?? "0.00").replace(".", ""));
}
function decimal(value: bigint) {
  const formatted = value.toString().padStart(3, "0");
  return formatted.slice(0, -2) + "." + formatted.slice(-2);
}
function amount(value: { toFixed(digits: number): string } | null | undefined) {
  return value?.toFixed(2) ?? null;
}

@Injectable()
export class Reports {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async sales(start: string, end: string) {
    const db = this.prisma.getClient();
    const scope = {
      kind: { in: ["contract", "procurement"] },
      archivedAt: null,
    } satisfies Prisma.FinancialRecordWhereInput;
    const [rows, undated, payments] = await db.$transaction(
      [
        db.financialRecord.findMany({
          where: {
            ...scope,
            status: { in: ["signed", "canceled"] },
            signatureDate: { not: null, lt: new Date(end) },
          },
          select: {
            id: true,
            title: true,
            kind: true,
            status: true,
            signatureDate: true,
            amount: true,
            receivedAmount: true,
            quotationId: true,
            sourceRevision: true,
          },
          orderBy: [
            { signatureDate: "asc" },
            { sourceRevision: "asc" },
            { id: "asc" },
          ],
        }),
        db.financialRecord.count({
          where: { ...scope, status: "signed", signatureDate: null },
        }),
        db.salesReceipt.findMany({
          where: {
            paidOn: { lt: new Date(end) },
            record: { ...scope, status: "signed" },
          },
          select: { recordId: true, paidOn: true, amount: true, fee: true },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    const totalsByRecord = new Map<string, bigint>();
    let netReceived = 0n;
    let periodReceipts = 0;
    for (const payment of payments) {
      const gross = cents(amount(payment.amount));
      totalsByRecord.set(
        payment.recordId,
        (totalsByRecord.get(payment.recordId) ?? 0n) + gross,
      );
      if (payment.paidOn.toISOString().slice(0, 10) >= start) {
        netReceived += gross - cents(amount(payment.fee));
        periodReceipts += 1;
      }
    }
    const seen = new Set<string>();
    const entries: ReportEntry[] = [];
    for (const row of rows) {
      const day = row.signatureDate!.toISOString().slice(0, 10);
      if (row.status === "signed" && row.quotationId) {
        if (seen.has(row.quotationId)) continue;
        seen.add(row.quotationId);
      }
      if (day >= start)
        entries.push({
          id: row.id,
          title: row.title,
          day,
          kind: row.kind,
          status: row.status,
          amount: amount(row.amount),
          received: totalsByRecord.has(row.id)
            ? decimal(totalsByRecord.get(row.id)!)
            : amount(row.receivedAmount),
        });
    }
    const signed = entries.filter(({ status }) => status === "signed");
    const received = signed.filter(({ received }) => received !== null);
    return {
      entries,
      undated,
      netReceived: periodReceipts ? decimal(netReceived) : null,
      total: decimal(
        signed.reduce((total, entry) => total + cents(entry.amount), 0n),
      ),
      received: received.length
        ? decimal(
            received.reduce(
              (total, entry) => total + cents(entry.received),
              0n,
            ),
          )
        : null,
      pending: received.length
        ? decimal(
            received.reduce(
              (total, entry) =>
                total + cents(entry.amount) - cents(entry.received),
              0n,
            ),
          )
        : null,
      unknownReceipts: signed.length - received.length,
      canceled: decimal(
        entries
          .filter(({ status }) => status === "canceled")
          .reduce((total, entry) => total + cents(entry.amount), 0n),
      ),
      count: signed.length,
      ...this.groups(signed),
    };
  }

  async breakdown(area: ReportArea, start: string, end: string) {
    if (area === "sales") {
      const { count, distribution, months, days } = await this.sales(
        start,
        end,
      );
      const receipts = await this.prisma.getClient().salesReceipt.groupBy({
        by: ["paidOn", "method"],
        where: {
          paidOn: { gte: new Date(start), lt: new Date(end) },
          record: { status: "signed", archivedAt: null },
        },
        _sum: { amount: true, fee: true },
      });
      return {
        count,
        distribution,
        months,
        days,
        netPayments: receipts.map((row) => ({
          day: row.paidOn.toISOString().slice(0, 10),
          method: row.method,
          amount: decimal(
            cents(amount(row._sum.amount)) - cents(amount(row._sum.fee)),
          ),
        })),
      };
    }
    const db = this.prisma.getClient();
    const dateFilter = { gte: new Date(start), lt: new Date(end) };
    let entries;
    if (area === "quotes") {
      const rows = await db.quotation.findMany({
        where: {
          createdAt: {
            gte: new Date(start + "T00:00:00-03:00"),
            lt: new Date(end + "T00:00:00-03:00"),
          },
        },
        select: { status: true, createdAt: true },
      });
      entries = rows.map((row) => ({
        status: row.status,
        day: row.createdAt.toLocaleDateString("sv-SE", {
          timeZone: "America/Sao_Paulo",
        }),
        amount: null,
      }));
    } else {
      const kind =
        area === "contracts"
          ? "contract"
          : area === "invoices"
            ? "invoice"
            : "procurement";
      const rows = await db.financialRecord.findMany({
        where: { kind, archivedAt: null, issueDate: dateFilter },
        select: { status: true, issueDate: true, amount: true },
      });
      entries = rows.map((row) => ({
        status: row.status,
        day: row.issueDate!.toISOString().slice(0, 10),
        amount: amount(row.amount),
      }));
    }
    return { count: entries.length, ...this.groups(entries) };
  }

  private groups(
    entries: { status: string; day: string; amount: string | null }[],
  ) {
    const days = new Map<string, { count: number; amount: bigint }>();
    const months = new Map<string, { count: number; amount: bigint }>();
    const statuses = new Map<string, number>();
    for (const entry of entries) {
      statuses.set(entry.status, (statuses.get(entry.status) ?? 0) + 1);
      for (const [groups, key] of [
        [days, entry.day],
        [months, entry.day.slice(0, 7)],
      ] as const) {
        const group = groups.get(key) ?? { count: 0, amount: 0n };
        groups.set(key, {
          count: group.count + 1,
          amount: group.amount + cents(entry.amount),
        });
      }
    }
    const distribution = [...statuses].map(([label, count]) => ({
      label,
      count,
    }));
    const serialize = (groups: typeof days) =>
      [...groups]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([label, item]) => ({
          label,
          count: item.count,
          amount: decimal(item.amount),
        }));
    return { distribution, months: serialize(months), days: serialize(days) };
  }
}

import {
  date,
  object,
  oneOf,
  scaled,
  text,
  uuid,
  QuoteError,
} from "../../quotations/domain/quotation";
import { parseContractFields, type ContractFields } from "./contract-fields";
export const RECORD_KINDS = [
  "contract",
  "procurement",
  "invoice",
  "payable",
] as const;
export const RECORD_STATUSES = [
  "draft",
  "active",
  "completed",
  "canceled",
] as const;
export const PAYABLE_STATUSES = [
  "pending",
  "paid",
  "scheduled",
  "canceled",
] as const;
export const PROCUREMENT_STATUSES = [
  "draft",
  "active",
  "review",
  "signed",
  "completed",
  "canceled",
] as const;
export const CONTRACT_STATUSES = [
  "active",
  "review",
  "approved",
  "signed",
  "canceled",
] as const;
export function contractOverdue(
  kind: string,
  status: string,
  dueDate: string | null,
  today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  }),
) {
  return (
    kind === "contract" && status !== "canceled" && !!dueDate && dueDate < today
  );
}
export const ATTACHMENT_KINDS = [
  "quotation",
  "contract",
  "procurement",
  "invoice",
  "other",
] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export type Owner =
  | { quotationId: string; recordId?: never; serviceOrderId?: never }
  | { recordId: string; quotationId?: never; serviceOrderId?: never }
  | { serviceOrderId: string; quotationId?: never; recordId?: never };
export function recordInput(body: unknown) {
  const b = object(body, [
    "version",
    "kind",
    "status",
    "title",
    "reference",
    "counterparty",
    "amount",
    "issueDate",
    "dueDate",
    "paidDate",
    "signatureDate",
    "receivedAmount",
    "notes",
    "quotationId",
    "documentText",
    "contractFields",
  ]);
  const kind = oneOf(b.kind, RECORD_KINDS);
  const status =
    kind === "contract"
      ? oneOf(b.status, CONTRACT_STATUSES)
      : kind === "procurement"
        ? oneOf(b.status, PROCUREMENT_STATUSES)
        : kind === "payable"
          ? oneOf(b.status, PAYABLE_STATUSES)
          : oneOf(b.status, RECORD_STATUSES);
  const amount =
    b.amount == null || b.amount === "" ? null : text(b.amount, 16, "o valor");
  if (amount !== null) scaled(amount);
  const dueDate = b.dueDate ? date(b.dueDate) : null;
  const paidDate = b.paidDate ? date(b.paidDate) : null;
  if (kind === "payable") {
    if (!dueDate || amount === null || scaled(amount) <= 0n)
      throw new QuoteError(
        "INVALID",
        "Informe o vencimento e um valor positivo.",
      );
    if ((status === "paid") !== Boolean(paidDate))
      throw new QuoteError(
        "INVALID",
        "Informe a data efetiva somente para contas realizadas.",
      );
    if (
      paidDate &&
      paidDate >
        new Date().toLocaleDateString("sv-SE", {
          timeZone: "America/Sao_Paulo",
        })
    ) {
      throw new QuoteError(
        "INVALID",
        "A data efetiva do pagamento não pode estar no futuro.",
      );
    }
  } else if (paidDate)
    throw new QuoteError(
      "INVALID",
      "A data de pagamento pertence a Contas e Pagamentos.",
    );
  const signatureDate =
    b.signatureDate === undefined
      ? undefined
      : b.signatureDate
        ? date(b.signatureDate)
        : null;
  const receivedAmount =
    b.receivedAmount === undefined
      ? undefined
      : b.receivedAmount == null || b.receivedAmount === ""
        ? null
        : text(b.receivedAmount, 16, "o valor recebido");
  if (
    receivedAmount != null &&
    (amount === null ||
      scaled(receivedAmount) > scaled(amount) ||
      !["contract", "procurement"].includes(kind))
  ) {
    throw new QuoteError(
      "INVALID",
      "O recebimento precisa corresponder ao valor de um contrato ou licitação.",
    );
  }
  return {
    signatureDate,
    receivedAmount,
    contractFields:
      kind === "contract" && b.contractFields !== undefined
        ? parseContractFields(b.contractFields)
        : undefined,
    kind,
    status,
    title: text(b.title, 160, "o título", true),
    reference: text(b.reference, 120, "a referência") || null,
    counterparty: text(b.counterparty, 200, "a outra parte") || null,
    amount,
    issueDate: b.issueDate ? date(b.issueDate) : null,
    dueDate,
    paidDate,
    documentText:
      b.documentText == null
        ? null
        : text(b.documentText, 100000, "o texto do contrato"),
    notes: text(b.notes, 10000, "as observações"),
    quotationId: b.quotationId ? uuid(b.quotationId) : null,
  };
}
export type RecordInput = ReturnType<typeof recordInput>;
export interface FinancialRecord extends Omit<RecordInput, "contractFields"> {
  contractFields?: ContractFields;
  id: string;
  version: number;
  sourceRevision: number | null;
  content: unknown;
  createdAt: string;
}
export interface Attachment {
  id: string;
  kind: (typeof ATTACHMENT_KINDS)[number];
  fileName: string;
  signed: boolean;
  actorName: string;
  createdAt: string;
}

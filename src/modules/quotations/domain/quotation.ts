import {
  parseUsage,
  InventoryError,
  type Usage,
  type UsageEstimate,
} from "../../inventory/domain/inventory";
export const UNITS = ["UN", "M", "M2", "M3", "H", "DIA", "SERV"] as const;
export const STATUSES = [
  "DRAFT",
  "REVIEW",
  "APPROVED",
  "SENT",
  "ACCEPTED",
  "REJECTED",
  "CANCELED",
] as const;
export type Status = (typeof STATUSES)[number];
export interface Actor {
  id: string;
  name: string;
}
export class QuoteError extends Error {
  constructor(
    public readonly code: "INVALID" | "NOT_FOUND" | "STALE",
    message: string,
  ) {
    super(message);
  }
}
export function object(value: unknown, keys: readonly string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new QuoteError("INVALID", "Campos inválidos");
  return value as Record<string, unknown>;
}
export function text(
  value: unknown,
  max: number,
  label: string,
  required = false,
): string {
  if (value == null && !required) return "";
  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    [...value].some(
      (char) => char.charCodeAt(0) < 32 && !["\n", "\r", "\t"].includes(char),
    ) ||
    (required && !value.trim())
  )
    throw new QuoteError("INVALID", `Preencha ${label} corretamente`);
  return value.trim();
}
export function uuid(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
  )
    throw new QuoteError("INVALID", "Identificador inválido");
  return value;
}
export function version(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new QuoteError("INVALID", "Versão inválida");
  return value;
}
export function oneOf<const T extends readonly string[]>(
  value: unknown,
  values: T,
): T[number] {
  if (typeof value !== "string" || !values.includes(value))
    throw new QuoteError("INVALID", "Seleção inválida");
  return value;
}
export function date(value: unknown): string {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value))
    throw new QuoteError("INVALID", "Data inválida (2000-2099)");
  const parsed = new Date(value + "T00:00:00Z");
  if (isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    throw new QuoteError("INVALID", "Data inválida");
  return value;
}
export function today() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"]
    .map((type) => parts.find((p) => p.type === type)!.value)
    .join("-");
}
export function scaled(value: unknown, digits = 2): bigint {
  if (
    typeof value !== "string" ||
    !new RegExp(`^(0|[1-9]\\d{0,8})(\\.\\d{1,${digits}})?$`).test(value)
  )
    throw new QuoteError(
      "INVALID",
      `Use decimal positivo com até ${digits} casas e nove dígitos inteiros`,
    );
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(digits, "0"));
}
export function decimal(value: bigint, digits = 2): string {
  const sign = value < 0n ? "-" : "";
  const s = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  return sign + s.slice(0, -digits) + "." + s.slice(-digits);
}
const MAX_TOTAL = 99999999999999n;
export interface Line {
  dimensions?: { length: string; width: string; depth?: string };
  catalogId: string;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  unitCost: string;
  lineTotal: string;
  lineCost: string;
}
export type QuotePlanning = {
  scheduleType?: "product" | "service";
  deliveryDate: string | null;
  startDate: string | null;
  endDate: string | null;
  assignmentType: "TEAM" | "PEOPLE";
  assigneeIds: string[];
};

function parsePlanning(value: unknown): QuotePlanning | null {
  if (value == null) return null;
  const input = object(value, [
    "deliveryDate",
    "startDate",
    "endDate",
    "assignmentType",
    "assigneeIds",
    "scheduleType",
  ]);
  const deliveryDate =
    input.deliveryDate == null ? null : date(input.deliveryDate);
  const startDate = input.startDate == null ? null : date(input.startDate);
  const endDate = input.endDate == null ? null : date(input.endDate);
  if (
    (deliveryDate && (startDate || endDate)) ||
    !!startDate !== !!endDate ||
    (startDate && endDate && startDate > endDate)
  ) {
    throw new QuoteError(
      "INVALID",
      "Informe uma data de entrega ou um período de execução válido.",
    );
  }
  const scheduleType =
    input.scheduleType === undefined
      ? startDate
        ? "service"
        : "product"
      : oneOf(input.scheduleType, ["product", "service"] as const);
  if (scheduleType === "service" && deliveryDate)
    throw new QuoteError(
      "INVALID",
      "Informe o início e a conclusão do serviço.",
    );
  const assignmentType = oneOf(input.assignmentType, [
    "TEAM",
    "PEOPLE",
  ] as const);
  if (!Array.isArray(input.assigneeIds) || input.assigneeIds.length > 100) {
    throw new QuoteError("INVALID", "Seleção de responsáveis inválida.");
  }
  return {
    scheduleType,
    deliveryDate,
    startDate,
    endDate,
    assignmentType,
    assigneeIds: [...new Set(input.assigneeIds.map(uuid))],
  };
}

export interface QuoteInput {
  resourceUsage?: Usage[];
  planning?: QuotePlanning | null;
  title: string;
  partyId: string | null;
  opportunityId: string | null;
  validUntil: string;
  terms: string;
  internalNotes: string;
  discount: string;
  freight: string;
  freightCost: string;
  items: Line[];
  subtotal: string;
  total: string;
  totalCost: string;
  profit: string;
  margin: string | null;
}
export interface Snapshot extends QuoteInput {
  resourceEstimates?: UsageEstimate[];
  resourceTotal?: string;
  assignedNames?: { id: string; name: string }[];
  customer: Record<string, string | null>;
  opportunityTitle: string | null;
}
export interface QuoteSearch {
  partyId?: string;
  page: number;
  search: string;
  status?: Status;
  opportunityId?: string;
}
export function calculate(body: unknown, resourceAmount = "0.00"): QuoteInput {
  const input = object(body, [
    "resourceUsage",
    "title",
    "partyId",
    "opportunityId",
    "validUntil",
    "terms",
    "internalNotes",
    "discount",
    "freight",
    "freightCost",
    "items",
    "version",
    "planning",
  ]);
  if (
    !Array.isArray(input.items) ||
    !input.items.length ||
    input.items.length > 60
  )
    throw new QuoteError("INVALID", "Informe de 1 a 60 itens");
  const items = input.items.map((raw): Line => {
    const row = object(raw, [
      "catalogId",
      "description",
      "unit",
      "quantity",
      "unitPrice",
      "unitCost",
      "dimensions",
    ]);
    const quantity = scaled(row.quantity, 3);
    if (!quantity)
      throw new QuoteError("INVALID", "Quantidade deve ser maior que zero");
    const price = scaled(row.unitPrice);
    const cost = scaled(row.unitCost);
    let dimensions: Line["dimensions"];
    if (row.dimensions != null) {
      const d = object(row.dimensions, ["length", "width", "depth"]);
      const length = scaled(d.length, 3);
      const width = scaled(d.width, 3);
      const depth = row.unit === "M3" ? scaled(d.depth, 3) : null;
      if (
        !length ||
        !width ||
        (depth !== null && !depth) ||
        !["M2", "M3"].includes(String(row.unit))
      )
        throw new QuoteError("INVALID", "Medidas inválidas para o item.");
      const measured =
        depth === null
          ? (length * width + 500n) / 1000n
          : (length * width * depth + 500000n) / 1000000n;
      if (measured !== quantity)
        throw new QuoteError(
          "INVALID",
          "A quantidade precisa corresponder às dimensões informadas.",
        );
      dimensions = {
        length: decimal(length, 3),
        width: decimal(width, 3),
        ...(depth !== null ? { depth: decimal(depth, 3) } : {}),
      };
    }
    return {
      ...(dimensions ? { dimensions } : {}),
      catalogId: uuid(row.catalogId),
      description: text(row.description, 300, "a descrição do item", true),
      unit: oneOf(row.unit, UNITS),
      quantity: decimal(quantity, 3),
      unitPrice: decimal(price),
      unitCost: decimal(cost),
      lineTotal: decimal((quantity * price + 500n) / 1000n),
      lineCost: decimal((quantity * cost + 500n) / 1000n),
    };
  });
  const cents = (s: string) => BigInt(s.replace(".", ""));
  const subtotal = items.reduce(
    (sum, line) => sum + cents(line.lineTotal),
    scaled(resourceAmount),
  );
  const discount = scaled(input.discount ?? "0");
  const freight = scaled(input.freight ?? "0");
  const freightCost = scaled(input.freightCost ?? "0");
  if (discount > subtotal)
    throw new QuoteError("INVALID", "Desconto não pode superar o subtotal");
  const total = subtotal - discount + freight;
  const totalCost = items.reduce(
    (sum, line) => sum + cents(line.lineCost),
    freightCost,
  );
  if (total > MAX_TOTAL || totalCost > MAX_TOTAL || subtotal > MAX_TOTAL)
    throw new QuoteError("INVALID", "Total excede o limite do orçamento");
  const profit = total - totalCost;
  const sign = profit < 0n ? -1n : 1n;
  const margin = total
    ? decimal(sign * ((profit * sign * 10000n + total / 2n) / total))
    : null;
  let resourceUsage: Usage[];
  try {
    resourceUsage = parseUsage(input.resourceUsage);
  } catch (error) {
    if (error instanceof InventoryError)
      throw new QuoteError("INVALID", error.message);
    throw error;
  }
  return {
    resourceUsage,
    ...(input.planning != null
      ? { planning: parsePlanning(input.planning) }
      : {}),
    title: text(input.title, 160, "o título", true),
    partyId:
      input.partyId == null || input.partyId === ""
        ? null
        : uuid(input.partyId),
    opportunityId: input.opportunityId ? uuid(input.opportunityId) : null,
    validUntil: date(input.validUntil),
    terms: text(input.terms, 4000, "as condições"),
    internalNotes: text(input.internalNotes, 2000, "as notas internas"),
    discount: decimal(discount),
    freight: decimal(freight),
    freightCost: decimal(freightCost),
    items,
    subtotal: decimal(subtotal),
    total: decimal(total),
    totalCost: decimal(totalCost),
    profit: decimal(profit),
    margin,
  };
}
export function catalogInput(body: unknown) {
  const row = object(body, [
    "name",
    "kind",
    "unit",
    "price",
    "cost",
    "active",
    "version",
  ]);
  if (typeof row.active !== "boolean")
    throw new QuoteError("INVALID", "Status inválido");
  return {
    name: text(row.name, 160, "o nome", true),
    kind: oneOf(row.kind, ["PRODUCT", "SERVICE"] as const),
    unit: oneOf(row.unit, UNITS),
    price: decimal(scaled(row.price)),
    cost: decimal(scaled(row.cost)),
    active: row.active,
  };
}
export function assertTransition(
  from: Status,
  to: Status,
  note: string,
  validUntil: string,
) {
  const next: Record<Status, Status[]> = {
    DRAFT: ["REVIEW", "CANCELED"],
    REVIEW: ["DRAFT", "APPROVED", "CANCELED"],
    APPROVED: ["SENT", "CANCELED"],
    SENT: ["ACCEPTED", "REJECTED", "CANCELED"],
    ACCEPTED: [],
    REJECTED: ["CANCELED"],
    CANCELED: [],
  };
  if (!next[from].includes(to))
    throw new QuoteError("INVALID", "Transição de orçamento não permitida");
  if (
    ["DRAFT", "REJECTED", "CANCELED", "SENT", "ACCEPTED"].includes(to) &&
    note.length < 3
  )
    throw new QuoteError(
      "INVALID",
      "Informe motivo ou referência do envio/aceite com ao menos três caracteres",
    );
  if (
    ["REVIEW", "APPROVED", "SENT", "ACCEPTED"].includes(to) &&
    validUntil < today()
  )
    throw new QuoteError(
      "INVALID",
      "Orçamento vencido: crie uma revisão com nova validade",
    );
}

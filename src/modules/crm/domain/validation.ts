import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  CrmError,
  INTERESTS,
  SOURCES,
  type ActivityInput,
  type OpportunityInput,
} from "./crm";
export function object(
  body: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !keys.includes(key))
  )
    throw new CrmError("INVALID", "Campos inválidos");
  return body as Record<string, unknown>;
}
export function text(
  value: unknown,
  max: number,
  label: string,
  required = false,
): string | null {
  if (value === undefined || value === null || value === "") {
    if (required) throw new CrmError("INVALID", `Informe ${label}`);
    return null;
  }
  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    value.includes("\u0000")
  )
    throw new CrmError("INVALID", `Preencha ${label} corretamente`);
  const result = value.trim();
  if (!result && required) throw new CrmError("INVALID", `Informe ${label}`);
  return result || null;
}
export function id(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      value,
    )
  )
    throw new CrmError("INVALID", "Identificador inválido");
  return value;
}
export function version(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new CrmError("INVALID", "Versão inválida");
  return value;
}
export function enumeration<const T extends readonly string[]>(
  value: unknown,
  options: T,
  label: string,
): T[number] {
  if (typeof value !== "string" || !options.includes(value))
    throw new CrmError("INVALID", `Selecione ${label}`);
  return value;
}
export function amount(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(value)
  )
    throw new CrmError(
      "INVALID",
      "Informe o valor estimado como decimal positivo, com até duas casas decimais.",
      "estimatedAmount",
    );
  const [whole, fraction = ""] = value.split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}
export function opportunityInput(
  body: unknown,
  actorId: string,
): OpportunityInput {
  const input = object(body, [
    "title",
    "interest",
    "source",
    "ownerId",
    "partyId",
    "contactName",
    "email",
    "phone",
    "estimatedAmount",
    "notes",
    "version",
  ]);
  const email = text(input.email, 254, "o e-mail")?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new CrmError("INVALID", "E-mail inválido", "email");
  const phoneText = text(input.phone, 30, "o telefone");
  if (phoneText && !/^[+\d()\s-]+$/.test(phoneText))
    throw new CrmError("INVALID", "Telefone inválido", "phone");
  const phone = phoneText?.replace(/\D/g, "") || null;
  if (phone && !/^\d{10,15}$/.test(phone))
    throw new CrmError(
      "INVALID",
      "Informe telefone com DDD (10 a 15 dígitos).",
      "phone",
    );
  const partyId =
    input.partyId === undefined ||
    input.partyId === null ||
    input.partyId === ""
      ? null
      : id(input.partyId);
  const contactName = text(input.contactName, 160, "a pessoa de contato");
  if (!partyId && (!contactName || (!email && !phone)))
    throw new CrmError(
      "INVALID",
      "Para um lead sem cliente vinculado, informe a pessoa de contato e e-mail ou telefone.",
    );
  return {
    title: text(input.title, 160, "o título", true)!,
    interest: enumeration(input.interest, INTERESTS, "o interesse"),
    source: enumeration(input.source, SOURCES, "a origem"),
    ownerId: input.ownerId ? id(input.ownerId) : actorId,
    partyId,
    contactName,
    email,
    phone,
    estimatedAmount: amount(input.estimatedAmount),
    notes: text(input.notes, 2000, "as observações"),
  };
}
export function calendarDate(value: unknown): string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value))
    throw new CrmError(
      "INVALID",
      "Informe uma data válida entre 2000 e 2099.",
      "dueDate",
    );
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    throw new CrmError("INVALID", "Data de prazo inválida", "dueDate");
  return value;
}
export function activityInput(body: unknown, actorId: string): ActivityInput {
  const input = object(body, [
    "title",
    "kind",
    "dueDate",
    "ownerId",
    "status",
    "notes",
    "version",
  ]);
  return {
    title: text(input.title, 160, "a atividade", true)!,
    kind: enumeration(input.kind, ACTIVITY_KINDS, "o tipo de atividade"),
    dueDate: calendarDate(input.dueDate),
    ownerId: input.ownerId ? id(input.ownerId) : actorId,
    status:
      input.status === undefined
        ? "OPEN"
        : enumeration(input.status, ACTIVITY_STATUSES, "a situação"),
    notes: text(input.notes, 2000, "as observações"),
  };
}

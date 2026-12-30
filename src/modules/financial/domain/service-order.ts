import {
  QuoteError,
  date,
  object,
  oneOf,
  text,
  uuid,
} from "../../quotations/domain/quotation";

export const ORDER_STATUSES = [
  "open",
  "in_progress",
  "completed",
  "canceled",
] as const;

export function orderInput(value: unknown) {
  const input = object(value, [
    "number",
    "progress",
    "location",
    "title",
    "description",
    "status",
    "openedDate",
    "dueDate",
    "notes",
    "originId",
    "assigneeIds",
    "version",
  ]);
  const opened = date(input.openedDate);
  const due = input.dueDate ? date(input.dueDate) : null;
  if (due && due < opened)
    throw new QuoteError(
      "INVALID",
      "O prazo deve ser igual ou posterior à abertura.",
    );
  if (!Array.isArray(input.assigneeIds) || input.assigneeIds.length > 100) {
    throw new QuoteError("INVALID", "Selecione até 100 responsáveis.");
  }
  const assigneeIds = [
    ...new Set(input.assigneeIds.map((id) => uuid(id).toLowerCase())),
  ];
  const progress = input.progress === undefined ? 0 : input.progress;
  if (typeof progress !== 'number' || !Number.isInteger(progress) || progress < 0 || progress > 100) throw new QuoteError('INVALID', 'Informe o progresso de 0 a 100.');
  return {
    progress,
    location: text(input.location, 200, 'o local'),
    number: text(input.number, 80, "o número", true).toUpperCase(),
    title: text(input.title, 160, "o título", true),
    description: text(input.description, 6000, "a descrição", true),
    status: oneOf(input.status, ORDER_STATUSES),
    openedDate: new Date(opened + "T00:00:00Z"),
    dueDate: due ? new Date(due + "T00:00:00Z") : null,
    notes: text(input.notes, 5000, "as observações"),
    originId: input.originId ? uuid(input.originId) : null,
    assigneeIds,
  };
}

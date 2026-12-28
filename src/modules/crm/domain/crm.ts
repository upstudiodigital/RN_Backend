export const STAGES = [
  "NEW",
  "QUALIFIED",
  "PROPOSAL",
  "NEGOTIATION",
  "WON",
  "LOST",
] as const;
export type Stage = (typeof STAGES)[number];
export const INTERESTS = [
  "EARTHWORK",
  "PAVING",
  "DRAINAGE",
  "PAVERS",
  "SLABS",
  "OTHER",
] as const;
export const SOURCES = [
  "WHATSAPP",
  "INDICATION",
  "SITE",
  "INSTAGRAM",
  "PHONE",
  "OTHER",
] as const;
export const ACTIVITY_KINDS = [
  "CALL",
  "WHATSAPP",
  "VISIT",
  "EMAIL",
  "TASK",
] as const;
export const ACTIVITY_STATUSES = ["OPEN", "DONE", "CANCELED"] as const;
export interface Actor {
  id: string;
  name: string;
}
export interface OpportunityInput {
  title: string;
  interest: (typeof INTERESTS)[number];
  source: (typeof SOURCES)[number];
  ownerId: string;
  partyId: string | null;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  estimatedAmount: string | null;
  notes: string | null;
}
export interface Opportunity extends OpportunityInput {
  id: string;
  ownerName: string;
  customerName: string | null;
  stage: Stage;
  lostReason: string | null;
  closedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}
export interface ActivityInput {
  title: string;
  kind: (typeof ACTIVITY_KINDS)[number];
  dueDate: string;
  ownerId: string;
  status: (typeof ACTIVITY_STATUSES)[number];
  notes: string | null;
}
export interface Activity extends ActivityInput {
  id: string;
  opportunityId: string;
  ownerName: string;
  completedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}
export interface CrmEvent {
  id: string;
  actorName: string;
  action: string;
  fields: string[];
  fromStage: Stage | null;
  toStage: Stage | null;
  note: string | null;
  createdAt: Date;
}
export interface CrmSearch {
  page: number;
  search: string;
  stage?: Stage;
  ownerId?: string;
}
export interface StageSummary {
  stage: Stage;
  count: number;
  estimatedAmount: string;
}
export class CrmError extends Error {
  constructor(
    public readonly code: "INVALID" | "NOT_FOUND" | "STALE" | "TRANSITION",
    message: string,
    public readonly field?: string,
  ) {
    super(message);
  }
}
export const TRANSITIONS: Record<Stage, readonly Stage[]> = {
  NEW: ["QUALIFIED", "LOST"],
  QUALIFIED: ["NEW", "PROPOSAL", "LOST"],
  PROPOSAL: ["QUALIFIED", "NEGOTIATION", "LOST"],
  NEGOTIATION: ["PROPOSAL", "WON", "LOST"],
  WON: ["NEGOTIATION"],
  LOST: ["NEW"],
};
export function assertTransition(
  from: Stage,
  to: Stage,
  reason: string | null,
  activeCustomer: boolean,
) {
  if (!TRANSITIONS[from].includes(to))
    throw new CrmError(
      "TRANSITION",
      "Esta mudança de etapa não é permitida. Atualize a oportunidade e siga o funil.",
    );
  if (
    (to === "LOST" || from === "WON" || from === "LOST") &&
    (!reason || reason.trim().length < 3)
  )
    throw new CrmError(
      "INVALID",
      "Informe o motivo da perda ou da reabertura (mínimo 3 caracteres).",
      "reason",
    );
  if (to === "WON" && !activeCustomer)
    throw new CrmError(
      "INVALID",
      "Vincule um cliente ativo antes de marcar a oportunidade como ganha.",
      "partyId",
    );
}

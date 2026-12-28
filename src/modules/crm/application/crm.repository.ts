import type {
  Actor,
  Activity,
  ActivityInput,
  CrmEvent,
  CrmSearch,
  Opportunity,
  OpportunityInput,
  Stage,
  StageSummary,
} from "../domain/crm";
export const CRM_REPOSITORY = Symbol("CRM_REPOSITORY");
export interface OpportunityData extends OpportunityInput {
  ownerName: string;
  customerName: string | null;
}
export interface ActivityData extends ActivityInput {
  ownerName: string;
}
export interface CrmRepository {
  list(query: CrmSearch): Promise<{ items: Opportunity[]; total: number }>;
  summary(query: CrmSearch): Promise<StageSummary[]>;
  find(id: string): Promise<Opportunity | null>;
  create(input: OpportunityData, actor: Actor): Promise<Opportunity>;
  update(
    id: string,
    version: number,
    input: OpportunityData,
    actor: Actor,
  ): Promise<Opportunity>;
  transition(
    id: string,
    version: number,
    from: Stage,
    to: Stage,
    reason: string | null,
    actor: Actor,
  ): Promise<Opportunity>;
  history(
    id: string,
    page: number,
  ): Promise<{ items: CrmEvent[]; total: number }>;
  activities(
    id: string,
    page: number,
    status?: ActivityInput["status"],
  ): Promise<{ items: Activity[]; total: number }>;
  createActivity(
    id: string,
    input: ActivityData,
    actor: Actor,
  ): Promise<Activity>;
  updateActivity(
    id: string,
    activityId: string,
    version: number,
    input: ActivityData,
    actor: Actor,
  ): Promise<Activity>;
}

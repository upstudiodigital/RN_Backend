export const OPPORTUNITY_DIRECTORY = Symbol("OPPORTUNITY_DIRECTORY");
export interface OpportunityDirectory {
  find(
    id: string,
  ): Promise<{ id: string; title: string; partyId: string | null } | null>;
  search(partyId: string): Promise<{ id: string; title: string }[]>;
}

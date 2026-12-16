import type { Actor, Party, PartyEvent, PartyInput, PartySearch } from '../domain/party';
export const PARTIES_REPOSITORY = Symbol('PARTIES_REPOSITORY');
export interface PartiesRepository {
  list(query: PartySearch): Promise<{ items: Party[]; total: number }>;
  find(id: string): Promise<Party | null>;
  create(input: PartyInput, actor: Actor): Promise<Party>;
  update(id: string, version: number, input: PartyInput, actor: Actor): Promise<Party>;
  history(id: string, page: number): Promise<{ items: PartyEvent[]; total: number }>;
}

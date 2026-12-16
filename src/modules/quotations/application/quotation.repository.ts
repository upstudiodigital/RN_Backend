import type { Actor, QuoteSearch, Snapshot, Status } from '../domain/quotation';
export const QUOTATION_REPOSITORY = Symbol('QUOTATION_REPOSITORY');
export interface CatalogItem { id: string; name: string; kind: string; unit: string; price: string; cost: string; active: boolean; version: number; }
export interface Revision { revision: number; payload: Snapshot; approvedAt: Date | null; createdAt: Date; actorName: string; }
export interface Quotation { id: string; number: number; title: string; partyId: string; customerName: string; opportunityId: string | null; status: Status; currentRevision: number; version: number; revisions: Revision[]; }
export interface QuoteEvent { id: string; action: string; actorName: string; revision: number; note: string | null; createdAt: Date; }
export interface QuotationRepository {
  catalog(page: number, search: string, activeOnly: boolean): Promise<{items:CatalogItem[];total:number}>;
  catalogFind(ids: string[]): Promise<CatalogItem[]>;
  catalogSave(id: string | null, version: number, input: Omit<CatalogItem,'id'|'version'>, actor: Actor): Promise<CatalogItem>;
  list(query: QuoteSearch): Promise<{items:Omit<Quotation,'revisions'>[];total:number}>;
  find(id: string): Promise<Quotation | null>;
  save(id: string | null, version: number, snapshot: Snapshot, actor: Actor): Promise<Quotation>;
  transition(id: string, version: number, from: Status, to: Status, note: string, revision: number, actor: Actor): Promise<Quotation>;
  history(id: string, page: number): Promise<{items:QuoteEvent[];total:number}>;
}

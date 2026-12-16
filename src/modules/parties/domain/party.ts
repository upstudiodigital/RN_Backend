export type PersonType = 'INDIVIDUAL' | 'COMPANY';
export interface PartyInput {
  name: string; tradeName: string | null; personType: PersonType; document: string | null;
  customer: boolean; supplier: boolean; active: boolean; contactName: string | null; email: string | null; phone: string | null;
  postalCode: string | null; street: string | null; number: string | null; complement: string | null; district: string | null; city: string | null; state: string | null;
}
export interface Party extends PartyInput { id: string; version: number; createdAt: Date; updatedAt: Date; }
export interface PartySearch { page: number; pageSize: number; search: string; kind?: 'customer' | 'supplier'; active?: boolean; }
export interface PartyEvent { id: string; actorName: string; action: string; fields: string[]; version: number; createdAt: Date; }
export interface Actor { id: string; name: string; }
export class PartyError extends Error {
  constructor(public readonly code: 'INVALID' | 'DUPLICATE' | 'NOT_FOUND' | 'STALE', message: string, public readonly field?: string) { super(message); }
}

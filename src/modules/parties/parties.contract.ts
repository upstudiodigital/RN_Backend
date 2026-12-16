export const CUSTOMER_DIRECTORY = Symbol('CUSTOMER_DIRECTORY');
export interface CustomerDirectory {
  find(id: string): Promise<{ id: string; name: string; active: boolean; customer: boolean; document?: string | null; email?: string | null; phone?: string | null; street?: string | null; number?: string | null; city?: string | null; state?: string | null } | null>;
  search(search: string): Promise<{ id: string; name: string }[]>;
}

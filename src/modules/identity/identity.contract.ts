// Contratos públicos consumidos pelos demais módulos.
export { RequirePermissions } from './presentation/auth-policy';
export type { SessionRequest } from './presentation/session-request';
export const SALES_DIRECTORY = Symbol('SALES_DIRECTORY');
export interface SalesDirectory {
  find(id: string): Promise<{ id: string; name: string } | null>;
  list(): Promise<{ id: string; name: string }[]>;
}

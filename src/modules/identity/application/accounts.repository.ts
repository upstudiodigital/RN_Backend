import type { Account, AccountInput, AccountUpdate, AccountSearch, AuditEntry, AuditSearch } from '../domain/accounts';
import { IdentityUser } from '../domain/identity';
export const ACCOUNTS_REPOSITORY = Symbol('ACCOUNTS_REPOSITORY');
export interface AccountsRepository {
  list(query: AccountSearch): Promise<{ items: Account[]; total: number }>;
  create(actorId: string, input: AccountInput, passwordHash: string): Promise<Account>;
  
  createUser(input: AccountInput, passwordHash: string): Promise<Account>;
  update(actorId: string, targetId: string, input: AccountUpdate): Promise<Account>;
  resetPassword(actorId: string, targetId: string, version: number, passwordHash: string): Promise<void>;
  passwordSnapshot(userId: string): Promise<{ passwordHash: string; version: number } | null>;
  changePassword(userId: string, version: number, passwordHash: string): Promise<void>;
   findUser(email: string): Promise<IdentityUser | null>;
  audit(query: AuditSearch): Promise<{ items: AuditEntry[]; total: number }>;
}

import type { IdentitySession, IdentityUser } from '../domain/identity';

export const IDENTITY_REPOSITORY = Symbol('IDENTITY_REPOSITORY');
export interface IdentityRepository {
  findUser(email: string): Promise<IdentityUser | null>;
  findSession(tokenHash: string): Promise<IdentitySession | null>;
  createSession(userId: string, tokenHash: string, expiresAt: Date, expectedPasswordHash: string): Promise<void>;
  revokeSession(id: string, userId: string): Promise<void>;
  recordFailure(): Promise<void>;
}
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export interface PasswordHasher { hash(password: string): Promise<string>; verify(password: string, encoded: string): Promise<boolean>; }

import type { Permission, Role } from './permissions';

export interface IdentityUser { id: string; name: string; nickname?: string | null; email: string; role: Role; active: boolean; passwordHash: string; mustChangePassword: boolean; }
export interface IdentitySession { id: string; expiresAt: Date; revokedAt: Date | null; user: IdentityUser; }
export interface SessionUser { id: string; name: string; nickname?: string | null; email: string; role: Role; permissions: readonly Permission[]; mustChangePassword: boolean; }
export class InvalidCredentials extends Error {}
export class InvalidSession extends Error {}

import type { Role } from "./permissions";
export interface Account {
  photoUrl?: string | null;
  id: string;
  name: string;
  nickname?: string | null;
  phone?: string | null;
  phoneCountry?: string;
  jobTitle?: string | null;
  operationalAvailable?: boolean;
  operationalReason?: string | null;
  email: string | null;
  role: Role;
  employee?: boolean;
  active: boolean;
  mustChangePassword: boolean;
  version: number;
  createdAt: Date;
}
export interface AccountInput {
  name: string;
  nickname?: string | null;
  phone?: string | null;
  phoneCountry?: string;
  jobTitle?: string | null;
  operationalAvailable?: boolean;
  operationalReason?: string | null;
  email: string | null;
  role: Role;
  employee?: boolean;
}
export interface AccountUpdate extends AccountInput {
  active: boolean;
  version: number;
}
export interface AccountSearch {
  page: number;
  pageSize: number;
  search: string;
  active?: boolean;
  role?: Role;
  employee?: boolean;
}
export interface AuditSearch {
  page: number;
  pageSize: number;
  action?: string;
}
export interface AuditEntry {
  id: string;
  action: string;
  userId: string | null;
  targetUserId: string | null;
  targetName: string | null;
  createdAt: Date;
  actor: string | null;
  details: unknown;
}
export class AccountError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "EMAIL_EXISTS"
      | "LAST_ADMIN"
      | "SELF_ACCESS"
      | "STALE"
      | "FORBIDDEN"
      | "INVALID_PASSWORD"
      | "SAME_PASSWORD",
  ) {
    super(code);
  }
}
export function assertAccessChange(
  actorId: string,
  current: { id: string; role: Role; active: boolean },
  next: { role: Role; active: boolean },
  activeAdmins: number,
) {
  if (actorId === current.id && (!next.active || next.role !== current.role))
    throw new AccountError("SELF_ACCESS");
  if (
    current.active &&
    current.role === "ADMIN" &&
    (!next.active || next.role !== "ADMIN") &&
    activeAdmins <= 1
  )
    throw new AccountError("LAST_ADMIN");
}

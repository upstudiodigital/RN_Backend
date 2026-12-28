export const ROLES = ['ADMIN', 'COMMERCIAL', 'FINANCE', 'FACTORY', 'LOGISTICS', 'FIELD', 'HR', 'ACCOUNTING', 'EMPLOYEE'] as const;
export type Role = typeof ROLES[number];
export const PERMISSIONS = ['financial:read', 'financial:write', 'inventory:read', 'inventory:write', 'admin:access', 'users:manage', 'audit:read', 'parties:read', 'parties:write', 'crm:read', 'crm:write', 'quotations:read', 'quotations:write', 'quotations:approve', 'sales:access', 'finance:access', 'production:access', 'logistics:access', 'projects:access', 'people:access', 'accounting:read'] as const;
export type Permission = typeof PERMISSIONS[number];
const matrix: Record<Role, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  COMMERCIAL: ['financial:read', 'financial:write', 'inventory:read', 'admin:access', 'sales:access', 'parties:read', 'parties:write', 'crm:read', 'crm:write', 'quotations:read', 'quotations:write'],
  FINANCE: ['financial:read', 'financial:write', 'admin:access', 'finance:access', 'parties:read'],
  FACTORY: ['inventory:read', 'inventory:write', 'admin:access', 'production:access'],
  LOGISTICS: ['inventory:read', 'inventory:write', 'admin:access', 'logistics:access'],
  FIELD: ['inventory:read', 'admin:access', 'projects:access'],
  HR: ['admin:access', 'people:access'],
  ACCOUNTING: ['financial:read', 'admin:access', 'accounting:read', 'parties:read'],
  EMPLOYEE: ['admin:access'],
};
export function permissionsFor(role: Role): readonly Permission[] { return matrix[role] ?? []; }

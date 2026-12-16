import { SetMetadata } from '@nestjs/common';
import type { Permission } from '../domain/permissions';
export const PUBLIC_ROUTE = 'rn.public';
export const REQUIRED_PERMISSIONS = 'rn.permissions';
export const PASSWORD_CHANGE_ALLOWED = 'rn.passwordChangeAllowed';
export const AllowPasswordChange = () => SetMetadata(PASSWORD_CHANGE_ALLOWED, true);
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(REQUIRED_PERMISSIONS, permissions);

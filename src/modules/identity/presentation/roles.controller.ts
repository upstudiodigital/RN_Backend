import { Controller, Get } from '@nestjs/common';
import { permissionsFor, ROLES } from '../domain/permissions';
import { RequirePermissions } from './auth-policy';

@Controller('identity/roles')
@RequirePermissions('users:manage')
export class RolesController {
  @Get()
  list() { return ROLES.map((role) => ({ role, permissions: permissionsFor(role) })); }
}

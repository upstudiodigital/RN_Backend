import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query, Req, UseFilters } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ManageAccounts } from '../application/manage-accounts';
import { Public, RequirePermissions } from './auth-policy';
import { AccountExceptionFilter } from './account-exception.filter';
import { email, objectBody, pagination, password, role, text, uuid, version } from './account-validation';
import type { SessionRequest } from './session-request';

@Controller('identity/users')
@RequirePermissions('users:manage')
@UseFilters(AccountExceptionFilter)
export class AccountsController {
  constructor(@Inject(ManageAccounts) private readonly accounts: ManageAccounts) {}
  
  @Get()
  list(@Query() query: Record<string, unknown>) {
    const pages = pagination(query);
    if (query.active !== undefined && !['true', 'false'].includes(query.active as string)) throw new BadRequestException('Filtro de status inválido');
    return this.accounts.list({ ...pages, search: query.search === undefined || query.search === '' ? '' : text(query.search, 160), ...(query.active === undefined ? {} : { active: query.active === 'true' }), ...(query.role === undefined ? {} : { role: role(query.role) }) });
  }
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['name', 'email', 'role', 'password']);
    return this.accounts.create(request.identity!.user.id, { name: text(input.name, 160), email: email(input.email), role: role(input.role) }, password(input.password));
  }

  @Post('register') 
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createUser(@Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['name', 'email', 'role', 'password']);
    return this.accounts.register({ name: text(input.name, 160), email: email(input.email), role: role(input.role) }, password(input.password));
  }
  @Patch(':id')
  update(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['name', 'email', 'role', 'active', 'version']);
    if (typeof input.active !== 'boolean') throw new BadRequestException('Status inválido');
    return this.accounts.update(request.identity!.user.id, uuid(id), { name: text(input.name, 160), email: email(input.email), role: role(input.role), active: input.active, version: version(input.version) });
  }
  @Post(':id/reset-password')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  reset(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['password', 'version']);
    return this.accounts.resetPassword(request.identity!.user.id, uuid(id), version(input.version), password(input.password));
  }
}

@Controller('identity/audit')
@RequirePermissions('audit:read')
export class AuditController {
  constructor(@Inject(ManageAccounts) private readonly accounts: ManageAccounts) {}
  @Get()
  list(@Query() query: Record<string, unknown>) {
    if (query.action !== undefined && (typeof query.action !== 'string' || !/^identity\.[a-z.]{1,70}$/.test(query.action))) throw new BadRequestException('Filtro de evento inválido');
    return this.accounts.audit({ ...pagination(query), ...(query.action === undefined ? {} : { action: query.action as string }) });
  }
}

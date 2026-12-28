import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query, Req, UseFilters } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ManageAccounts } from '../application/manage-accounts';
import { Public, RequirePermissions } from './auth-policy';
import { AccountExceptionFilter } from './account-exception.filter';
import { email, objectBody, pagination, password, role, text, uuid, version } from './account-validation';
import type { SessionRequest } from './session-request';

function nickname(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  return text(value, 60);
}

function employeeFlag(userType: unknown, legacyEmployee: unknown): boolean | undefined {
  if (userType !== undefined) {
    if (userType !== 'employee' && userType !== 'standard') throw new BadRequestException('Tipo de usuário inválido');
    return userType === 'employee';
  }
  if (legacyEmployee !== undefined && typeof legacyEmployee !== 'boolean') throw new BadRequestException('Tipo de usuário inválido');
  return legacyEmployee;
}

function withUserType<T extends { employee?: boolean }>(account: T) {
  return { ...account, userType: account.employee ? 'employee' : 'standard' };
}

@Controller('identity/users')
@RequirePermissions('users:manage')
@UseFilters(AccountExceptionFilter)
export class AccountsController {
  constructor(@Inject(ManageAccounts) private readonly accounts: ManageAccounts) {}
  
  @Get()
  async list(@Query() query: Record<string, unknown>) {
    const pages = pagination(query);
    if (query.active !== undefined && !['true', 'false'].includes(query.active as string)) throw new BadRequestException('Filtro de status inválido');
    const result = await this.accounts.list({ ...pages, search: query.search === undefined || query.search === '' ? '' : text(query.search, 160), ...(query.active === undefined ? {} : { active: query.active === 'true' }), ...(query.role === undefined ? {} : { role: role(query.role) }) });
    return { ...result, items: result.items.map(withUserType) };
  }
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(@Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['name', 'nickname', 'email', 'role', 'password', 'employee', 'userType']);
    const selectedRole = role(input.role);
    return withUserType(await this.accounts.create(request.identity!.user.id, { name: text(input.name, 160), nickname: nickname(input.nickname), email: email(input.email), role: selectedRole, employee: employeeFlag(input.userType, input.employee) }, password(input.password)));
  }

  @Post('register') 
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createUser(@Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['name', 'email', 'role', 'password']);
    const selectedRole = role(input.role);
    if (selectedRole === 'EMPLOYEE') throw new BadRequestException('O perfil Funcionário deve ser cadastrado pela administração.');
    return this.accounts.register({ name: text(input.name, 160), nickname: nickname(input.nickname), email: email(input.email), role: selectedRole }, password(input.password));
  }
  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    const input = objectBody(body, ['name', 'nickname', 'email', 'role', 'active', 'version', 'employee', 'userType']);
    if (typeof input.active !== 'boolean') throw new BadRequestException('Status inválido');
    const selectedRole = role(input.role);
    return withUserType(await this.accounts.update(request.identity!.user.id, uuid(id), { name: text(input.name, 160), nickname: nickname(input.nickname), email: email(input.email), role: selectedRole, active: input.active, employee: employeeFlag(input.userType, input.employee), version: version(input.version) }));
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

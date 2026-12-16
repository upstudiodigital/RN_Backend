import { BadRequestException, Body, Controller, HttpCode, Inject, Post, Req, Res, UseFilters } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ManageAccounts } from '../application/manage-accounts';
import { AllowPasswordChange, RequirePermissions } from './auth-policy';
import { AccountExceptionFilter } from './account-exception.filter';
import { objectBody, password } from './account-validation';
import type { SessionRequest } from './session-request';
import { cookieName, cookieOptions } from './config';

@Controller('auth/password')
@RequirePermissions('admin:access')
@UseFilters(AccountExceptionFilter)
export class PasswordController {
  constructor(@Inject(ManageAccounts) private readonly accounts: ManageAccounts) {}
  @Post()
  @AllowPasswordChange()
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async change(@Body() body: unknown, @Req() request: SessionRequest, @Res({ passthrough: true }) response: Response) {
    const input = objectBody(body, ['currentPassword', 'newPassword']);
    if (typeof input.currentPassword !== 'string' || !input.currentPassword.length || input.currentPassword.length > 128) throw new BadRequestException('Informe a senha atual');
    await this.accounts.changePassword(request.identity!.user.id, input.currentPassword, password(input.newPassword));
    response.clearCookie(cookieName(), cookieOptions());
  }
}

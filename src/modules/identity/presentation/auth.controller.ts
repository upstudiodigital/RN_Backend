import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Authenticate } from '../application/authenticate';
import { InvalidCredentials } from '../domain/identity';
import { AllowPasswordChange, Public, RequirePermissions } from './auth-policy';
import { cookieName, cookieOptions } from './config';
import type { SessionRequest } from './session-request';

@Controller('auth')
export class AuthController {
  constructor(@Inject(Authenticate) private readonly auth: Authenticate) {}
  @Post('login')
  @Public()
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Informe e-mail e senha');
    const { email, password } = body as Record<string, unknown>;
    if (Object.keys(body).some((k) => !['email', 'password'].includes(k)) || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 1 || password.length > 128) throw new BadRequestException('Informe e-mail e senha válidos');
    try {
      const session = await this.auth.login(email, password);
      response.cookie(cookieName(), session.token, { ...cookieOptions(), expires: session.expiresAt });
    } catch (error) { if (error instanceof InvalidCredentials) throw new UnauthorizedException('E-mail ou senha inválidos'); throw error; }
  }
  @Get('me')
  @AllowPasswordChange()
  @RequirePermissions('admin:access')
  me(@Req() request: SessionRequest) {
    const { user, csrfToken, expiresAt } = request.identity!;
    return { user, csrfToken, expiresAt: expiresAt.toISOString() };
  }
  @Post('logout')
  @AllowPasswordChange()
  @HttpCode(204)
  @RequirePermissions('admin:access')
  async logout(@Req() request: SessionRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.identity!.sessionId, request.identity!.user.id);
    response.clearCookie(cookieName(), cookieOptions());
  }
}

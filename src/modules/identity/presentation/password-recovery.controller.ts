import { BadRequestException, Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PasswordRecovery } from '../infrastructure/password-recovery';
import { email, objectBody, password } from './account-validation';
import { Public } from './auth-policy';

@Controller('auth')
export class PasswordRecoveryController {
  constructor(@Inject(PasswordRecovery) private readonly recovery: PasswordRecovery) {}

  @Post('forgot-password')
  @Public()
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  request(@Body() body: unknown) {
    this.recovery.request(email(objectBody(body, ['email']).email));
  }

  @Post('reset-password')
  @Public()
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async reset(@Body() body: unknown) {
    const input = objectBody(body, ['email', 'code', 'password']);
    if (typeof input.code !== 'string' || !/^[A-Z0-9]{6}$/.test(input.code)) {
      throw new BadRequestException('Informe o código de seis caracteres.');
    }
    await this.recovery.reset(email(input.email), input.code, password(input.password));
  }
}

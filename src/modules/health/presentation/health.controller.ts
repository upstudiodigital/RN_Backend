import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { CheckReadiness } from '../application/check-readiness';
import { Public } from '../../identity/presentation/auth-policy';

@Controller('health')
@Public()
export class HealthController {
  constructor(@Inject(CheckReadiness) private readonly readiness: CheckReadiness) {}
  @Get('live')
  live() { return { status: 'ok', service: 'rn-admin-api' }; }
  @Get('ready')
  async ready() {
    if (!await this.readiness.execute()) throw new ServiceUnavailableException('Banco indisponível');
    return { status: 'ok', database: 'available' };
  }
}

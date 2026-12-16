import { Module } from '@nestjs/common';
import { PrismaService } from '../../shared/infrastructure/prisma.service';
import { CheckReadiness } from './application/check-readiness';
import { HEALTH_PROBE, type HealthProbe } from './application/health.port';
import { HealthController } from './presentation/health.controller';
import { DatabaseModule } from '../../shared/infrastructure/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [HealthController],
  providers: [{ provide: HEALTH_PROBE, useExisting: PrismaService },
    { provide: CheckReadiness, inject: [HEALTH_PROBE], useFactory: (probe: HealthProbe) => new CheckReadiness(probe) }],
})
export class HealthModule {}

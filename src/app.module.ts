import { Module } from '@nestjs/common';
import { QuotationsModule } from './modules/quotations/quotations.module';
import { HealthModule } from './modules/health/health.module';
import { IdentityModule } from './modules/identity/identity.module';
import { PartiesModule } from './modules/parties/parties.module';
import { CrmModule } from './modules/crm/crm.module';

@Module({ imports: [IdentityModule, HealthModule, PartiesModule, CrmModule, QuotationsModule] })
export class AppModule {}

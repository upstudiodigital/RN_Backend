import { FinancialModule } from "./modules/financial/financial.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { TeamsModule } from "./modules/teams/teams.module";
import { Module } from "@nestjs/common";
import { QuotationsModule } from "./modules/quotations/quotations.module";
import { HealthModule } from "./modules/health/health.module";
import { IdentityModule } from "./modules/identity/identity.module";
import { PartiesModule } from "./modules/parties/parties.module";
import { CrmModule } from "./modules/crm/crm.module";

@Module({
  imports: [
    FinancialModule,
    InventoryModule,
    IdentityModule,
    HealthModule,
    PartiesModule,
    CrmModule,
    TeamsModule,
    QuotationsModule,
  ],
})
export class AppModule {}

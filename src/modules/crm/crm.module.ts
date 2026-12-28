import { Module } from "@nestjs/common";
import { OPPORTUNITY_DIRECTORY } from "./crm.contract";
import { PrismaOpportunityDirectory } from "./infrastructure/opportunity-directory";
import { DatabaseModule } from "../../shared/infrastructure/database.module";
import { IdentityModule } from "../identity/identity.module";
import {
  SALES_DIRECTORY,
  type SalesDirectory,
} from "../identity/identity.contract";
import { PartiesModule } from "../parties/parties.module";
import {
  CUSTOMER_DIRECTORY,
  type CustomerDirectory,
} from "../parties/parties.contract";
import {
  CRM_REPOSITORY,
  type CrmRepository,
} from "./application/crm.repository";
import { ManageCrm } from "./application/manage-crm";
import { PrismaCrmRepository } from "./infrastructure/prisma-crm.repository";
import { CrmController } from "./presentation/crm.controller";
@Module({
  imports: [DatabaseModule, IdentityModule, PartiesModule],
  controllers: [CrmController],
  providers: [
    { provide: OPPORTUNITY_DIRECTORY, useClass: PrismaOpportunityDirectory },
    { provide: CRM_REPOSITORY, useClass: PrismaCrmRepository },
    {
      provide: ManageCrm,
      inject: [CRM_REPOSITORY, CUSTOMER_DIRECTORY, SALES_DIRECTORY],
      useFactory: (
        repository: CrmRepository,
        customers: CustomerDirectory,
        owners: SalesDirectory,
      ) => new ManageCrm(repository, customers, owners),
    },
  ],
  exports: [OPPORTUNITY_DIRECTORY],
})
export class CrmModule {}

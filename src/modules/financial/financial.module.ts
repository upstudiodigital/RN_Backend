import { CatalogArchiveController } from './presentation/catalog-archive.controller';
import { FinancialRecordActionsController } from './presentation/financial-record-actions.controller';
import { SalesReceiptsController } from "./presentation/sales-receipts.controller";
import { ReportsController } from "./presentation/reports.controller";
import { Reports } from "./infrastructure/reports";
import { PayablesController } from "./presentation/payables.controller";
import { Payables } from "./infrastructure/payables";
import { OperationalOverviewController } from "./presentation/operational-overview.controller";
import { OperationalOverview } from "./infrastructure/operational-overview";
import { ServiceOrdersController } from "./presentation/service-orders.controller";
import { ServiceOrders } from "./infrastructure/service-orders";
import { FinancialResourcesController } from "./presentation/financial-resources.controller";
import { FinancialResources } from "./infrastructure/financial-resources";
import { CloudinaryDocuments } from "../../shared/infrastructure/cloudinary-documents";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../shared/infrastructure/database.module";
import { QuotationsModule } from "../quotations/quotations.module";
import { ManageQuotations } from "../quotations/application/manage-quotations";
import {
  FINANCIAL_REPOSITORY,
  type FinancialRepository,
} from "./application/financial.repository";
import { ManageFinancial } from "./application/manage-financial";
import { PrismaFinancialRepository } from "./infrastructure/prisma-financial.repository";
import { FinancialController } from "./presentation/financial.controller";
@Module({
  imports: [DatabaseModule, QuotationsModule],
  controllers: [CatalogArchiveController, FinancialRecordActionsController,
    SalesReceiptsController,
    FinancialController,
    FinancialResourcesController,
    ServiceOrdersController,
    OperationalOverviewController,
    PayablesController,
    ReportsController,
  ],
  providers: [
    Reports,
    Payables,
    OperationalOverview,
    FinancialResources,
    ServiceOrders,
    CloudinaryDocuments,
    { provide: FINANCIAL_REPOSITORY, useClass: PrismaFinancialRepository },
    {
      provide: ManageFinancial,
      inject: [FINANCIAL_REPOSITORY, ManageQuotations],
      useFactory: (repo: FinancialRepository, quotes: ManageQuotations) =>
        new ManageFinancial(repo, quotes),
    },
  ],
})
export class FinancialModule {}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/infrastructure/database.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { ManageQuotations } from '../quotations/application/manage-quotations';
import { FINANCIAL_REPOSITORY, type FinancialRepository } from './application/financial.repository';
import { ManageFinancial } from './application/manage-financial';
import { PrismaFinancialRepository } from './infrastructure/prisma-financial.repository';
import { FinancialController } from './presentation/financial.controller';
@Module({imports:[DatabaseModule,QuotationsModule],controllers:[FinancialController],providers:[{provide:FINANCIAL_REPOSITORY,useClass:PrismaFinancialRepository},{provide:ManageFinancial,inject:[FINANCIAL_REPOSITORY,ManageQuotations],useFactory:(repo:FinancialRepository,quotes:ManageQuotations)=>new ManageFinancial(repo,quotes)}]})
export class FinancialModule {}

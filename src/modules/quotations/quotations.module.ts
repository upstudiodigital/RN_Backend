import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/infrastructure/database.module';
import { PartiesModule } from '../parties/parties.module';
import { CUSTOMER_DIRECTORY, type CustomerDirectory } from '../parties/parties.contract';
import { CrmModule } from '../crm/crm.module';
import { OPPORTUNITY_DIRECTORY, type OpportunityDirectory } from '../crm/crm.contract';
import { QUOTATION_REPOSITORY, type QuotationRepository } from './application/quotation.repository';
import { ManageQuotations } from './application/manage-quotations';
import { PrismaQuotationRepository } from './infrastructure/prisma-quotation.repository';
import { QuotationsController } from './presentation/quotations.controller';
@Module({imports:[DatabaseModule,PartiesModule,CrmModule],controllers:[QuotationsController],providers:[{provide:QUOTATION_REPOSITORY,useClass:PrismaQuotationRepository},{provide:ManageQuotations,inject:[QUOTATION_REPOSITORY,CUSTOMER_DIRECTORY,OPPORTUNITY_DIRECTORY],useFactory:(repo:QuotationRepository,customers:CustomerDirectory,opportunities:OpportunityDirectory)=>new ManageQuotations(repo,customers,opportunities)}]})
export class QuotationsModule{}

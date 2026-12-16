import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../shared/infrastructure/database.module';
import { PARTIES_REPOSITORY, type PartiesRepository } from './application/parties.repository';
import { ManageParties } from './application/manage-parties';
import { PrismaPartiesRepository } from './infrastructure/prisma-parties.repository';
import { PartiesController } from './presentation/parties.controller';
import { CUSTOMER_DIRECTORY } from './parties.contract';
import { PrismaCustomerDirectory } from './infrastructure/customer-directory';
@Module({ imports: [DatabaseModule], controllers: [PartiesController], providers: [
  { provide: PARTIES_REPOSITORY, useClass: PrismaPartiesRepository },
  { provide: CUSTOMER_DIRECTORY, useClass: PrismaCustomerDirectory },
  { provide: ManageParties, inject: [PARTIES_REPOSITORY], useFactory: (repository: PartiesRepository) => new ManageParties(repository) },
], exports: [CUSTOMER_DIRECTORY] })
export class PartiesModule {}

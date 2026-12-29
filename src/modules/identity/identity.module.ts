import { AccountPhotoController } from "./presentation/account-photo.controller";
import { CloudinaryDocuments } from "../../shared/infrastructure/cloudinary-documents";
import { UserPreferencesController } from "./presentation/user-preferences.controller";
import { PasswordRecovery } from "./infrastructure/password-recovery";
import { PasswordRecoveryController } from "./presentation/password-recovery.controller";
import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { DatabaseModule } from "../../shared/infrastructure/database.module";
import { Authenticate } from "./application/authenticate";
import {
  IDENTITY_REPOSITORY,
  PASSWORD_HASHER,
  type IdentityRepository,
  type PasswordHasher,
} from "./application/identity.repository";
import { PrismaIdentityRepository } from "./infrastructure/prisma-identity.repository";
import { ScryptPasswords } from "./infrastructure/scrypt-passwords";
import { AuthController } from "./presentation/auth.controller";
import { RolesController } from "./presentation/roles.controller";
import { IdentityGuard } from "./presentation/identity.guard";
import {
  AccountsController,
  AuditController,
} from "./presentation/accounts.controller";
import { PasswordController } from "./presentation/password.controller";
import { ManageAccounts } from "./application/manage-accounts";
import {
  ACCOUNTS_REPOSITORY,
  type AccountsRepository,
} from "./application/accounts.repository";
import { PrismaAccountsRepository } from "./infrastructure/prisma-accounts.repository";
import { SALES_DIRECTORY } from "./identity.contract";
import { PrismaSalesDirectory } from "./infrastructure/sales-directory";

@Module({
  imports: [
    DatabaseModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
  ],
  controllers: [
    AccountPhotoController,
    UserPreferencesController,
    AuthController,
    RolesController,
    AccountsController,
    AuditController,
    PasswordController,
    PasswordRecoveryController,
  ],
  providers: [
    CloudinaryDocuments,
    PasswordRecovery,
    { provide: SALES_DIRECTORY, useClass: PrismaSalesDirectory },
    { provide: IDENTITY_REPOSITORY, useClass: PrismaIdentityRepository },
    { provide: PASSWORD_HASHER, useClass: ScryptPasswords },
    { provide: ACCOUNTS_REPOSITORY, useClass: PrismaAccountsRepository },
    {
      provide: ManageAccounts,
      inject: [ACCOUNTS_REPOSITORY, PASSWORD_HASHER],
      useFactory: (repo: AccountsRepository, passwords: PasswordHasher) =>
        new ManageAccounts(repo, passwords),
    },
    {
      provide: Authenticate,
      inject: [IDENTITY_REPOSITORY, PASSWORD_HASHER],
      useFactory: (repo: IdentityRepository, passwords: PasswordHasher) =>
        new Authenticate(repo, passwords),
    },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: IdentityGuard },
  ],
  exports: [SALES_DIRECTORY],
})
export class IdentityModule {}

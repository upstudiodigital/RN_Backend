import type {
  AccountInput,
  AccountUpdate,
  AccountSearch,
  AuditSearch,
} from "../domain/accounts";
import { AccountError } from "../domain/accounts";
import type { AccountsRepository } from "./accounts.repository";
import type { PasswordHasher } from "./identity.repository";

export class ManageAccounts {
  constructor(
    private readonly accounts: AccountsRepository,
    private readonly passwords: PasswordHasher,
  ) {}
  list(query: AccountSearch) {
    return this.accounts.list(query);
  }
  audit(query: AuditSearch) {
    return this.accounts.audit(query);
  }
  async create(actorId: string, input: AccountInput, password: string) {
    return this.accounts.create(
      actorId,
      { ...input, employee: input.role === "EMPLOYEE" ? true : input.employee },
      await this.passwords.hash(password),
    );
  }

  async register(input: AccountInput, password: string) {
    const user = await this.accounts.findUser(
      input?.email.trim().toLowerCase(),
    );

    const passwordHashed = await this.passwords.hash(password);

    return this.accounts.createUser(input, passwordHashed);
  }

  
  update(actorId: string, id: string, input: AccountUpdate) {
    return this.accounts.update(actorId, id, { ...input, employee: input.role === "EMPLOYEE" ? true : input.employee });
  }
  async resetPassword(
    actorId: string,
    id: string,
    version: number,
    password: string,
  ) {
    if (actorId === id) throw new AccountError("SELF_ACCESS");
    const current = await this.accounts.passwordSnapshot(id);
    if (!current) throw new AccountError("NOT_FOUND");
    if (await this.passwords.verify(password, current.passwordHash))
      throw new AccountError("SAME_PASSWORD");
    await this.accounts.resetPassword(
      actorId,
      id,
      version,
      await this.passwords.hash(password),
    );
  }
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const current = await this.accounts.passwordSnapshot(userId);
    if (
      !current ||
      !(await this.passwords.verify(currentPassword, current.passwordHash))
    )
      throw new AccountError("INVALID_PASSWORD");
    if (currentPassword === newPassword)
      throw new AccountError("SAME_PASSWORD");
    await this.accounts.changePassword(
      userId,
      current.version,
      await this.passwords.hash(newPassword),
    );
  }
}

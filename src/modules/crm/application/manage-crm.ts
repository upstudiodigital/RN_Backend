import {
  CrmError,
  assertTransition,
  type Actor,
  type ActivityInput,
  type CrmSearch,
  type Stage,
} from "../domain/crm";
import { activityInput, opportunityInput } from "../domain/validation";
import type { CrmRepository } from "./crm.repository";
import type { CustomerDirectory } from "../../parties/parties.contract";
import type { SalesDirectory } from "../../identity/identity.contract";
export class ManageCrm {
  constructor(
    private readonly repository: CrmRepository,
    private readonly customers: CustomerDirectory,
    private readonly owners: SalesDirectory,
  ) {}
  list(query: CrmSearch) {
    return this.repository.list(query);
  }
  summary(query: CrmSearch) {
    return this.repository.summary(query);
  }
  async get(id: string) {
    const record = await this.repository.find(id);
    if (!record) throw new CrmError("NOT_FOUND", "Oportunidade não encontrada");
    return record;
  }
  customerOptions(search: string) {
    return this.customers.search(search);
  }
  ownerOptions() {
    return this.owners.list();
  }
  private async owner(id: string) {
    const owner = await this.owners.find(id);
    if (!owner)
      throw new CrmError(
        "INVALID",
        "Selecione um responsável comercial ativo, com senha pessoal definida.",
        "ownerId",
      );
    return owner;
  }
  private async customer(id: string) {
    const customer = await this.customers.find(id);
    if (!customer?.active || !customer.customer)
      throw new CrmError(
        "INVALID",
        "Selecione um cliente ativo no cadastro de clientes e fornecedores.",
        "partyId",
      );
    return customer;
  }
  async create(body: unknown, actor: Actor) {
    const input = opportunityInput(body, actor.id);
    const owner = await this.owner(input.ownerId);
    const customer = input.partyId ? await this.customer(input.partyId) : null;
    return this.repository.create(
      { ...input, ownerName: owner.name, customerName: customer?.name ?? null },
      actor,
    );
  }
  async update(id: string, version: number, body: unknown, actor: Actor) {
    const current = await this.get(id);
    if (current.version !== version)
      throw new CrmError(
        "STALE",
        "A oportunidade mudou. Atualize antes de salvar.",
      );
    const input = opportunityInput(body, actor.id);
    const owner = await this.owner(input.ownerId);
    let customerName = current.customerName;
    if (input.partyId !== current.partyId || current.stage === "WON")
      customerName = input.partyId
        ? (await this.customer(input.partyId)).name
        : null;
    if (current.stage === "WON" && !input.partyId)
      throw new CrmError(
        "INVALID",
        "Uma oportunidade ganha precisa manter um cliente vinculado.",
        "partyId",
      );
    return this.repository.update(
      id,
      version,
      { ...input, ownerName: owner.name, customerName },
      actor,
    );
  }
  async transition(
    id: string,
    version: number,
    to: Stage,
    reason: string | null,
    actor: Actor,
  ) {
    const current = await this.get(id);
    if (current.version !== version)
      throw new CrmError(
        "STALE",
        "A oportunidade mudou. Atualize antes de mudar a etapa.",
      );
    const customer =
      to === "WON" && current.partyId
        ? await this.customer(current.partyId)
        : null;
    assertTransition(current.stage, to, reason, !!customer);
    return this.repository.transition(
      id,
      version,
      current.stage,
      to,
      reason,
      actor,
    );
  }
  async history(id: string, page: number) {
    await this.get(id);
    return this.repository.history(id, page);
  }
  async activities(id: string, page: number, status?: ActivityInput["status"]) {
    await this.get(id);
    return this.repository.activities(id, page, status);
  }
  async createActivity(id: string, body: unknown, actor: Actor) {
    await this.get(id);
    const input = activityInput(body, actor.id);
    const owner = await this.owner(input.ownerId);
    return this.repository.createActivity(
      id,
      { ...input, ownerName: owner.name },
      actor,
    );
  }
  async updateActivity(
    id: string,
    activityId: string,
    version: number,
    body: unknown,
    actor: Actor,
  ) {
    await this.get(id);
    const input = activityInput(body, actor.id);
    const owner = await this.owner(input.ownerId);
    return this.repository.updateActivity(
      id,
      activityId,
      version,
      { ...input, ownerName: owner.name },
      actor,
    );
  }
}

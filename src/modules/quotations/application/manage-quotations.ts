import { contractDraft } from "./contract-draft";
import type { InventoryDirectory } from "../../inventory/inventory.contract";
import {
  estimateUsage,
  decimal,
  InventoryError,
} from "../../inventory/domain/inventory";
import type { CustomerDirectory } from "../../parties/parties.contract";
import type { OpportunityDirectory } from "../../crm/crm.contract";
import {
  assertTransition,
  calculate,
  catalogInput,
  QuoteError,
  today,
  type Actor,
  type QuoteSearch,
  type Status,
} from "../domain/quotation";
import type { QuotationRepository } from "./quotation.repository";
export class ManageQuotations {
  constructor(
    private readonly repo: QuotationRepository,
    private readonly customers: CustomerDirectory,
    private readonly opportunities: OpportunityDirectory,
    private readonly inventory?: InventoryDirectory,
  ) {}
  catalog(page: number, search: string, activeOnly: boolean) {
    return this.repo.catalog(page, search, activeOnly);
  }
  catalogSave(id: string | null, version: number, body: unknown, actor: Actor) {
    return this.repo.catalogSave(id, version, catalogInput(body), actor);
  }
  list(query: QuoteSearch) {
    return this.repo.list(query);
  }
  async get(id: string) {
    const quote = await this.repo.find(id);
    if (!quote) throw new QuoteError("NOT_FOUND", "Orçamento não encontrado");
    return quote;
  }
  customerOptions(search: string) {
    return this.customers.search(search);
  }
  opportunityOptions(partyId: string) {
    return this.opportunities.search(partyId);
  }
  async preview(body: unknown) {
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new QuoteError("INVALID", "Dados do orçamento inválidos.");
    const base = calculate({ ...body, discount: "0" });
    try {
      const usage = base.resourceUsage ?? [];
      if (usage.length && !this.inventory)
        throw new QuoteError("INVALID", "Inventário indisponível.");
      const assets = usage.length
        ? await this.inventory!.find(usage.map((u) => u.assetId))
        : [];
      const resourceEstimates = estimateUsage(usage, assets);
      const resourceTotal = decimal(
        resourceEstimates.reduce(
          (sum, r) => sum + BigInt(r.amount.replace(".", "")),
          0n,
        ),
        2,
      );
      return {
        ...calculate(body, resourceTotal),
        resourceEstimates,
        resourceTotal,
      };
    } catch (error) {
      if (error instanceof InventoryError)
        throw new QuoteError("INVALID", error.message);
      throw error;
    }
  }
  async save(id: string | null, version: number, body: unknown, actor: Actor) {
    if (id) {
      const current = await this.get(id);
      if (current.version !== version)
        throw new QuoteError("STALE", "Orçamento alterado. Atualize a tela.");
      if (["ACCEPTED", "CANCELED"].includes(current.status))
        throw new QuoteError(
          "INVALID",
          "Orçamento aceito ou cancelado não admite revisão",
        );
    }
    const input = await this.preview(body);
    const customer = input.partyId
      ? await this.customers.find(input.partyId)
      : null;
    if (input.partyId && (!customer?.active || !customer.customer))
      throw new QuoteError("INVALID", "Vincule um cliente ativo");
    if (input.validUntil < today())
      throw new QuoteError(
        "INVALID",
        "A validade deve ser hoje ou uma data futura",
      );
    const opportunity = input.opportunityId
      ? await this.opportunities.find(input.opportunityId)
      : null;
    if (
      input.opportunityId &&
      (!opportunity || opportunity.partyId !== input.partyId)
    )
      throw new QuoteError(
        "INVALID",
        "A oportunidade precisa estar vinculada ao mesmo cliente",
      );
    const catalog = await this.repo.catalogFind([
      ...new Set(input.items.map((item) => item.catalogId)),
    ]);
    for (const line of input.items) {
      const item = catalog.find((c) => c.id === line.catalogId);
      if (!item?.active || item.unit !== line.unit)
        throw new QuoteError(
          "INVALID",
          "Item inativo ou unidade diferente do catálogo. Revise os itens.",
        );
    }
    const hasService = catalog.some((item) => item.kind === "SERVICE");
    const planning = input.planning;
    if (
      (planning?.deliveryDate || planning?.startDate) &&
      hasService !== (planning.scheduleType === "service")
    ) {
      throw new QuoteError(
        "INVALID",
        hasService
          ? "Informe o período de execução para orçamentos com serviço."
          : "Informe uma data ou um intervalo de entrega para orçamentos de materiais.",
      );
    }
    const snapshot = customer
      ? {
          id: customer.id,
          name: customer.name,
          document: customer.document ?? null,
          email: customer.email ?? null,
          phone: customer.phone ?? null,
          street: customer.street ?? null,
          number: customer.number ?? null,
          city: customer.city ?? null,
          state: customer.state ?? null,
        }
      : {
          id: null,
          name: null,
          document: null,
          email: null,
          phone: null,
          street: null,
          number: null,
          city: null,
          state: null,
        };
    return this.repo.save(
      id,
      version,
      {
        ...input,
        customer: snapshot,
        opportunityTitle: opportunity?.title ?? null,
      },
      actor,
    );
  }
  async transition(
    id: string,
    version: number,
    to: Status,
    note: string,
    actor: Actor,
  ) {
    const q = await this.get(id);
    if (q.version !== version)
      throw new QuoteError("STALE", "Orçamento alterado. Atualize a tela.");
    const revision = q.revisions.find((r) => r.revision === q.currentRevision)!;
    assertTransition(q.status, to, note, revision.payload.validUntil);
    return this.repo.transition(
      id,
      version,
      q.status,
      to,
      note,
      q.currentRevision,
      actor,
    );
  }
  async remove(id: string, version: number, actor: Actor) {
    const quote = await this.get(id);
    if (quote.version !== version)
      throw new QuoteError("STALE", "Orçamento alterado. Atualize a tela.");
    if (!["DRAFT", "CANCELED"].includes(quote.status))
      throw new QuoteError(
        "INVALID",
        "Somente orçamentos em rascunho ou cancelados podem ser excluídos.",
      );
    await this.repo.remove(id, version, actor);
    return { deleted: true };
  }
  async history(id: string, page: number) {
    await this.get(id);
    return this.repo.history(id, page);
  }
  async contract(id: string) {
    return contractDraft(await this.get(id), {
      legalName: process.env.RN_COMPANY_LEGAL_NAME,
      tradeName: process.env.RN_COMPANY_TRADE_NAME,
      document: process.env.RN_COMPANY_DOCUMENT,
      address: process.env.RN_COMPANY_ADDRESS,
    });
  }
  async proposal(id: string, revision: number) {
    const quote = await this.get(id);
    const saved = quote.revisions.find((r) => r.revision === revision);
    if (!saved) throw new QuoteError("NOT_FOUND", "Revisão não encontrada");
    return { quote, revision: saved };
  }
}

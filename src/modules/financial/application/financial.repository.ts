import type { Actor } from "../../quotations/domain/quotation";
import type { ContractDraft } from "../../quotations/application/contract-draft";
import type {
  Attachment,
  FinancialRecord,
  Owner,
  RecordInput,
  RecordKind,
} from "../domain/financial";
export const FINANCIAL_REPOSITORY = Symbol("FINANCIAL_REPOSITORY");
export interface FinancialRepository {
  list(
    kind: RecordKind,
    search: string,
    page: number,
  ): Promise<{ items: FinancialRecord[]; total: number }>;
  get(id: string): Promise<FinancialRecord | null>;
  save(
    id: string | null,
    version: number,
    input: RecordInput,
    actor: Actor,
  ): Promise<FinancialRecord>;
  contract(
    id: string,
    version: number,
    draft: ContractDraft,
    actor: Actor,
  ): Promise<FinancialRecord>;
  attachments(owner: Owner): Promise<Attachment[]>;
  upload(
    owner: Owner,
    file: Omit<Attachment, "id" | "createdAt" | "actorName"> & {
      bytes: Buffer;
    },
    actor: Actor,
  ): Promise<Attachment>;
  download(
    owner: Owner,
    id: string,
  ): Promise<(Attachment & { bytes: Buffer }) | null>;
}

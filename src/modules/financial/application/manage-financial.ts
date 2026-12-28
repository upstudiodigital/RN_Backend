import { QuoteError, oneOf, text } from "../../quotations/domain/quotation";
import type { Actor } from "../../quotations/domain/quotation";
import type { ManageQuotations } from "../../quotations/application/manage-quotations";
import {
  ATTACHMENT_KINDS,
  RECORD_KINDS,
  recordInput,
} from "../domain/financial";
import type { Owner } from "../domain/financial";
import type { FinancialRepository } from "./financial.repository";
export class ManageFinancial {
  constructor(
    private readonly repo: FinancialRepository,
    private readonly quotes: ManageQuotations,
  ) {}
  list(kind: unknown, search: unknown, page: number) {
    return this.repo.list(
      oneOf(kind, RECORD_KINDS),
      text(search, 160, "a busca"),
      page,
    );
  }
  async get(id: string) {
    const row = await this.repo.get(id);
    if (!row)
      throw new QuoteError("NOT_FOUND", "Registro financeiro não encontrado.");
    return row;
  }
  async save(id: string | null, version: number, body: unknown, actor: Actor) {
    const input = recordInput(body);
    if (input.quotationId) await this.quotes.get(input.quotationId);
    if (id) {
      const current = await this.get(id);
      if (current.kind !== input.kind)
        throw new QuoteError(
          "INVALID",
          "A categoria do registro não pode ser alterada.",
        );
    }
    return this.repo.save(id, version, input, actor);
  }
  async generate(quotationId: string, actor: Actor) {
    const quote = await this.quotes.get(quotationId);
    const draft = await this.quotes.contract(quotationId, {
      document: process.env.RN_COMPANY_DOCUMENT,
      address: process.env.RN_COMPANY_ADDRESS,
    });
    return this.repo.contract(quotationId, quote.version, draft, actor);
  }
  async owner(owner: Owner) {
    if (owner.quotationId) await this.quotes.get(owner.quotationId);
    else await this.get(owner.recordId!);
  }
  async attachments(owner: Owner) {
    await this.owner(owner);
    return this.repo.attachments(owner);
  }
  async upload(
    owner: Owner,
    file: { buffer: Buffer; originalname: string } | undefined,
    kind: unknown,
    signed: unknown,
    actor: Actor,
  ) {
    await this.owner(owner);
    if (!file?.buffer.length || file.buffer.length > 10485760)
      throw new QuoteError("INVALID", "Selecione um arquivo de até 10 MB.");
    const b = file.buffer;
    let mimeType = "";
    if (b.subarray(0, 5).toString() === "%PDF-") mimeType = "application/pdf";
    else if (
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      mimeType = "image/png";
    else if (b[0] === 255 && b[1] === 216 && b[2] === 255)
      mimeType = "image/jpeg";
    else if (
      file.originalname.toLowerCase().endsWith(".xml") &&
      b.subarray(0, 200).toString("utf8").trimStart().startsWith("<")
    )
      mimeType = "application/xml";
    if (!mimeType) throw new QuoteError("INVALID", "Use PDF, PNG, JPG ou XML.");
    if (signed !== "true" && signed !== "false")
      throw new QuoteError("INVALID", "Informe se o documento foi assinado.");
    const fileName =
      file.originalname
        .split(/[\\/]/)
        .pop()!
        .replace(/[<>:"|?*]/g, "_")
        .replace(/\p{Cc}/gu, "")
        .slice(0, 180) || "documento";
    return this.repo.upload(
      owner,
      {
        kind: oneOf(kind, ATTACHMENT_KINDS),
        fileName,
        mimeType,
        size: b.length,
        signed: signed === "true",
        bytes: b,
      },
      actor,
    );
  }
  async download(owner: Owner, id: string) {
    await this.owner(owner);
    const file = await this.repo.download(owner, id);
    if (!file) throw new QuoteError("NOT_FOUND", "Anexo não encontrado.");
    return file;
  }
}

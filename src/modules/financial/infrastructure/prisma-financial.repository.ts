import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { CloudinaryDocuments } from "../../../shared/infrastructure/cloudinary-documents";
import { PrismaService } from "../../../shared/infrastructure/prisma.service";
import { QuoteError } from "../../quotations/domain/quotation";
import type { Actor } from "../../quotations/domain/quotation";
import type { ContractDraft } from "../../quotations/application/contract-draft";
import type {
  FinancialRecord as Row,
  FinancialAttachment as FileRow,
  Prisma,
} from "../../../generated/prisma/client";
import type { ContractFields } from "../domain/contract-fields";
import { contractOverdue } from "../domain/financial";
import type {
  FinancialRecord,
  Owner,
  RecordInput,
  RecordKind,
} from "../domain/financial";
import type { FinancialRepository } from "../application/financial.repository";
const map = (r: Row): FinancialRecord => ({
  ...r,
  contractFields: (r.contractFields as ContractFields | null) ?? undefined,
  ...(r.kind === "contract"
    ? {
        status:
          r.status === "draft"
            ? ("active" as const)
            : r.status === "completed"
              ? ("approved" as const)
              : r.status,
        overdue: contractOverdue(
          r.kind,
          r.status,
          r.dueDate?.toISOString().slice(0, 10) ?? null,
        ),
      }
    : {}),
  amount: r.amount?.toFixed(2) ?? null,
  issueDate: r.issueDate?.toISOString().slice(0, 10) ?? null,
  dueDate: r.dueDate?.toISOString().slice(0, 10) ?? null,
  receivedAmount: r.receivedAmount?.toFixed(2) ?? null,
  signatureDate: r.signatureDate?.toISOString().slice(0, 10) ?? null,
  paidDate: r.paidDate?.toISOString().slice(0, 10) ?? null,
  createdAt: r.createdAt.toISOString(),
});
const metadata = (
  r: Pick<
    FileRow,
    "id" | "kind" | "fileName" | "signed" | "actorName" | "createdAt"
  >,
) => ({
  id: r.id,
  kind: r.kind,
  fileName: r.fileName,
  signed: r.signed,
  actorName: r.actorName,
  createdAt: r.createdAt.toISOString(),
});
const selection = {
  id: true,
  kind: true,
  fileName: true,
  signed: true,
  actorName: true,
  createdAt: true,
} as const;
const stale = () =>
  new QuoteError(
    "STALE",
    "Registro alterado. Atualize a tela e tente novamente.",
  );
@Injectable()
export class PrismaFinancialRepository implements FinancialRepository {
  private readonly logger = new Logger(PrismaFinancialRepository.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CloudinaryDocuments) private readonly cloud: CloudinaryDocuments,
  ) {}
  async list(kind: RecordKind, search: string, page: number) {
    const db = this.prisma.getClient();
    const where: Prisma.FinancialRecordWhereInput = {
      kind,
      archivedAt: null,
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { reference: { contains: search, mode: "insensitive" } },
              { counterparty: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await db.$transaction([
      db.financialRecord.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 10,
        skip: (page - 1) * 10,
      }),
      db.financialRecord.count({ where }),
    ]);
    return { items: items.map(map), total };
  }
  async get(id: string) {
    const row = await this.prisma
      .getClient()
      .financialRecord.findFirst({ where: { id, archivedAt: null } });
    return row ? map(row) : null;
  }
  async save(
    id: string | null,
    version: number,
    input: RecordInput,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const data = {
        ...input,
        ...(input.documentText === null && input.contractFields
          ? { documentText: undefined }
          : {}),
        issueDate: input.issueDate
          ? new Date(input.issueDate + "T00:00:00Z")
          : null,
        dueDate: input.dueDate ? new Date(input.dueDate + "T00:00:00Z") : null,
        paidDate: input.paidDate
          ? new Date(input.paidDate + "T00:00:00Z")
          : null,
        signatureDate:
          input.signatureDate === undefined
            ? undefined
            : input.signatureDate
              ? new Date(input.signatureDate + "T00:00:00Z")
              : null,
      };
      let row: Row;
      if (id) {
        const result = await db.financialRecord.updateMany({
          where: { id, version, kind: input.kind, archivedAt: null },
          data: { ...data, version: { increment: 1 } },
        });
        if (!result.count) throw stale();
        row = await db.financialRecord.findUniqueOrThrow({ where: { id } });
      } else row = await db.financialRecord.create({ data });
      await db.auditEvent.create({
        data: {
          userId: actor.id,
          action: "financial.record.saved",
          details: { recordId: row.id, kind: row.kind, version: row.version },
        },
      });
      return map(row);
    });
  }
  async contract(
    quotationId: string,
    version: number,
    draft: ContractDraft,
    actor: Actor,
  ) {
    return this.prisma.getClient().$transaction(async (db) => {
      const rows = await db.$queryRaw<
        { version: number; status: string }[]
      >`SELECT "version", "status" FROM "quotations" WHERE "id"=${quotationId}::uuid FOR UPDATE`;
      if (
        !rows[0] ||
        rows[0].version !== version ||
        !["APPROVED", "SENT", "ACCEPTED"].includes(rows[0].status)
      )
        throw stale();
      const originKey = `contract:${quotationId}:${draft.revision}`;
      const existing = await db.financialRecord.findUnique({
        where: { originKey },
      });
      if (existing) return map(existing);
      const row = await db.financialRecord.create({
        data: {
          kind: "contract",
          status: "active",
          dueDate: draft.dueDate
            ? new Date(draft.dueDate + "T00:00:00Z")
            : null,
          amount: draft.total,
          title: draft.title,
          reference: `Orçamento #${draft.number} · revisão ${draft.revision}`,
          counterparty: draft.customer,
          quotationId,
          sourceRevision: draft.revision,
          originKey,
          documentText: draft.text,
          content: JSON.parse(JSON.stringify(draft)) as Prisma.InputJsonValue,
        },
      });
      await db.auditEvent.create({
        data: {
          userId: actor.id,
          action: "financial.contract.generated",
          details: { recordId: row.id, quotationId, revision: draft.revision },
        },
      });
      return map(row);
    });
  }
  async attachments(owner: Owner) {
    return (
      await this.prisma
        .getClient()
        .financialAttachment.findMany({
          where: { ...owner, removedAt: null },
          select: selection,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        })
    ).map(metadata);
  }
  async serviceOrderExists(id: string) {
    return (
      (await this.prisma
        .getClient()
        .serviceOrder.count({ where: { id, archivedAt: null } })) > 0
    );
  }
  async upload(
    owner: Owner,
    file: Parameters<FinancialRepository["upload"]>[1],
    actor: Actor,
    replaceId?: string,
  ) {
    const { folder, bytes, mimeType, ...fields } = file;
    const remoteFile = { bytes, fileName: fields.fileName, mimeType };
    if (
      !this.cloud.configured &&
      (process.env.NODE_ENV === "production" || owner.serviceOrderId)
    ) {
      throw new ServiceUnavailableException(
        "O armazenamento de documentos precisa ser configurado.",
      );
    }
    if (replaceId) {
      return this.prisma.getClient().$transaction(
        async (db) => {
          await db.$queryRaw`SELECT id FROM financial_attachments WHERE id = ${replaceId}::uuid FOR UPDATE`;
          const existing = await db.financialAttachment.findFirst({
            where: { ...owner, id: replaceId, removedAt: null },
          });
          if (!existing)
            throw new QuoteError("NOT_FOUND", "Anexo não encontrado.");
          if (existing.signed)
            throw new QuoteError(
              "INVALID",
              "Documentos assinados são preservados no histórico.",
            );
          const uploaded =
            existing.cloudPublicId || this.cloud.configured
              ? await this.cloud.upload(
                  folder,
                  remoteFile,
                  existing.cloudPublicId ?? undefined,
                )
              : null;
          const row = await db.financialAttachment.update({
            where: { id: replaceId },
            data: {
              ...fields,
              ...uploaded,
              actorId: actor.id,
              actorName: actor.name,
              bytes: uploaded ? null : Uint8Array.from(bytes),
            },
            select: selection,
          });
          await db.auditEvent.create({
            data: {
              userId: actor.id,
              action: "financial.attachment.replaced",
              details: { attachmentId: replaceId, ...owner },
            },
          });
          return metadata(row);
        },
        { timeout: 40_000 },
      );
    }
    const remote = this.cloud.configured
      ? await this.cloud.upload(folder, remoteFile)
      : null;
    try {
      return await this.prisma.getClient().$transaction(async (db) => {
        await db.$queryRaw`SELECT pg_advisory_xact_lock(726002)::text`;
        if (owner.serviceOrderId) {
          const [order] = await db.$queryRaw<{ id: string }[]>`
           SELECT id FROM service_orders WHERE id = ${owner.serviceOrderId}::uuid AND "archivedAt" IS NULL FOR SHARE`;
          if (!order)
            throw new QuoteError(
              "NOT_FOUND",
              "Ordem de serviço não encontrada.",
            );
        }
        if (
          (await db.financialAttachment.count({
            where: { ...owner, removedAt: null },
          })) >= 50
        ) {
          throw new QuoteError("INVALID", "Limite de 50 anexos por cadastro.");
        }
        const row = await db.financialAttachment.create({
          data: {
            ...owner,
            ...fields,
            ...remote,
            actorId: actor.id,
            actorName: actor.name,
            bytes: remote ? null : Uint8Array.from(bytes),
          },
          select: selection,
        });
        await db.auditEvent.create({
          data: {
            userId: actor.id,
            action: "financial.attachment.uploaded",
            details: {
              attachmentId: row.id,
              ...owner,
              kind: row.kind,
              signed: row.signed,
            },
          },
        });
        return metadata(row);
      });
    } catch (error) {
      if (remote) {
        // Confirm the database did not commit before deleting an uploaded asset.
        try {
          const persisted = await this.prisma
            .getClient()
            .financialAttachment.count({
              where: { cloudAssetId: remote.cloudAssetId },
            });
          if (!persisted) await this.cloud.removeUnlinked(remote.cloudPublicId);
        } catch {
          this.logger.warn(
            `Falha ao verificar ou remover um upload incompleto: ${remote.cloudPublicId}`,
          );
        }
      }
      throw error;
    }
  }
  async removeAttachment(owner: Owner, id: string, actor: Actor) {
    await this.prisma.getClient().$transaction(
      async (db) => {
        await db.$queryRaw`SELECT id FROM financial_attachments WHERE id = ${id}::uuid FOR UPDATE`;
        const file = await db.financialAttachment.findFirst({
          where: { ...owner, id, removedAt: null },
        });
        if (!file) throw new QuoteError("NOT_FOUND", "Anexo não encontrado.");
        if (file.signed)
          throw new QuoteError(
            "INVALID",
            "Documentos assinados são preservados no histórico.",
          );
        if (file.cloudPublicId)
          await this.cloud.removeUnlinked(file.cloudPublicId);
        await db.financialAttachment.delete({ where: { id } });
        await db.auditEvent.create({
          data: {
            userId: actor.id,
            action: "financial.attachment.removed",
            details: { attachmentId: id, ...owner },
          },
        });
      },
      { timeout: 40_000 },
    );
  }
  async download(owner: Owner, id: string) {
    const row = await this.prisma
      .getClient()
      .financialAttachment.findFirst({
        where: { ...owner, id, removedAt: null },
      });
    if (!row) return null;
    const bytes = row.cloudAssetId
      ? await this.cloud.download(row.cloudAssetId)
      : Buffer.from(row.bytes!);
    const extension = row.fileName.split(".").at(-1)?.toLowerCase() ?? "";
    const mimeTypes: Record<string, string> = {
      pdf: "application/pdf",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      xml: "application/xml",
    };
    return {
      ...metadata(row),
      bytes,
      mimeType: mimeTypes[extension] ?? "application/octet-stream",
    };
  }
}

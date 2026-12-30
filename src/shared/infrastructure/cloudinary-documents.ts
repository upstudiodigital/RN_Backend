import { createHash, randomUUID } from "node:crypto";
import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";

export type DocumentFolder =
  | "contracts"
  | "bids"
  | "invoices"
  | "budgets"
  | "service-orders"
  | "payables"
  | "inventory"
  | "employees"
  | "users"
  | "wallpapers";
const maxBytes = 10 * 1024 * 1024;
const type = "authenticated";

@Injectable()
export class CloudinaryDocuments {
  private configuration() {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    const key = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloud && !key && !secret) return null;
    if (!cloud || !/^[a-z0-9_-]+$/i.test(cloud) || !key || !secret) {
      throw new ServiceUnavailableException(
        "Configure o armazenamento de documentos.",
      );
    }
    return { cloud, key, secret };
  }

  get configured() {
    return this.configuration() !== null;
  }

  private async request(
    action: string,
    parameters: Record<string, string>,
    body = new FormData(),
  ) {
    const config = this.configuration();
    if (!config)
      throw new ServiceUnavailableException(
        "O armazenamento de documentos precisa ser configurado.",
      );
    const signed = {
      ...parameters,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const message = Object.entries(signed)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join("&");
    const signature = createHash("sha256")
      .update(message + config.secret)
      .digest("hex");
    for (const [name, value] of Object.entries({
      ...signed,
      signature,
      api_key: config.key,
    }))
      body.set(name, value);
    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${config.cloud}/${action}`,
        {
          method: "POST",
          body,
          signal: AbortSignal.timeout(30_000),
          redirect: "error",
        },
      );
      if (!response.ok) throw new Error("Cloudinary");
      return response;
    } catch {
      throw new BadGatewayException(
        "Falha ao acessar o armazenamento de documentos.",
      );
    }
  }

  async upload(
    folder: DocumentFolder,
    file: { fileName: string; bytes: Buffer; mimeType: string },
    existingPublicId?: string,
  ) {
    const extension = file.fileName.split(".").at(-1)!.toLowerCase();
    const publicId =
      existingPublicId ?? `${folder}/${randomUUID()}.${extension}`;
    const data = new FormData();
    data.set(
      "file",
      new Blob([Uint8Array.from(file.bytes)], { type: file.mimeType }),
      file.fileName,
    );
    const response = await this.request(
      "raw/upload",
      {
        public_id: publicId,
        type,
        overwrite: existingPublicId ? "true" : "false",
        ...(existingPublicId ? { invalidate: "true" } : {}),
      },
      data,
    );
    const asset = (await response.json()) as {
      asset_id?: string;
      public_id?: string;
      secure_url?: string;
    };
    if (
      !asset.asset_id ||
      asset.public_id !== publicId ||
      !asset.secure_url?.startsWith("https://")
    ) {
      throw new BadGatewayException(
        "O provedor não confirmou o armazenamento.",
      );
    }
    return {
      cloudAssetId: asset.asset_id,
      cloudPublicId: publicId,
      cloudUrl: asset.secure_url,
    };
  }

  deliveryUrl(storedUrl?: string | null): string | null {
    if (!storedUrl) return null;
    const config = this.configuration();
    if (!config) return null;
    const prefix = `https://res.cloudinary.com/${config.cloud}/raw/authenticated/`;
    if (!storedUrl.startsWith(prefix)) return null;
    const path = storedUrl.slice(prefix.length);
    if (!path || path.includes('?') || path.includes('#')) return null;
    // Cloudinary already signs secure_url for authenticated raw uploads.
    if (/^s--[A-Za-z0-9_-]+--\//.test(path)) return storedUrl;
    const publicId = decodeURIComponent(path).replace(/^v[0-9]+\//, '');
    const parameters = {
      public_id: publicId,
      format: publicId.split('.').at(-1) ?? '',
      type: 'authenticated',
      attachment: 'false',
      expires_at: String(Math.floor(Date.now() / 1000) + 3600),
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const message = Object.entries(parameters).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${key}=${value}`).join('&');
    const signature = createHash('sha256').update(message + config.secret).digest('hex');
    return `https://api.cloudinary.com/v1_1/${config.cloud}/raw/download?${new URLSearchParams({ ...parameters, signature, api_key: config.key })}`;
  }

  async download(id: string, size?: number) {
    const response = await this.request("asset/download", { asset_id: id });
    const reader = response.body?.getReader();
    if (!reader) throw new BadGatewayException("Documento indisponível.");
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > (size ?? maxBytes) || length > maxBytes)
          throw new Error("Tamanho inesperado");
        chunks.push(value);
      }
      if (!length || (size !== undefined && length !== size))
        throw new Error("Tamanho inesperado");
      return Buffer.concat(chunks, length);
    } catch {
      await reader.cancel().catch(() => undefined);
      throw new BadGatewayException(
        "O armazenamento devolveu um documento incompleto ou inválido.",
      );
    } finally {
      reader.releaseLock();
    }
  }

  async removeUnlinked(publicId: string) {
    const response = await this.request("raw/destroy", {
      public_id: publicId,
      type,
      invalidate: "true",
    });
    const { result } = (await response.json()) as { result?: string };
    if (result !== "ok" && result !== "not found") {
      throw new BadGatewayException(
        "O provedor não confirmou a exclusão do arquivo.",
      );
    }
  }
}

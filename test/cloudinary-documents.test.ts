import { strict as assert } from "node:assert";
import { test } from "node:test";
import { CloudinaryDocuments } from "../src/shared/infrastructure/cloudinary-documents";

test("Cloudinary: upload autenticado por pasta e leitura server-side valida o tamanho", async (t) => {
  const names = [
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
  ] as const;
  const previous = names.map((name) => process.env[name]);
  Object.assign(process.env, {
    CLOUDINARY_CLOUD_NAME: "rn-test-cloud",
    CLOUDINARY_API_KEY: "synthetic-key",
    CLOUDINARY_API_SECRET: "synthetic-secret",
  });
  t.after(() => {
    names.forEach((name, index) => {
      const value = previous[index];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  });
  const bytes = Buffer.from("documento sintético");
  let existingPublicId: string | undefined;
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      assert.match(url, /^https:\/\/api.cloudinary.com\/v1_1\/rn-test-cloud\//);
      assert.equal(init.redirect, "error");
      const form = init.body as FormData;
      assert.match(String(form.get("signature")), /^[a-f0-9]{64}$/);
      assert.equal(form.get("api_secret"), null);
      if (url.endsWith("/raw/destroy")) {
        assert.equal(form.get("public_id"), existingPublicId);
        assert.equal(form.get("invalidate"), "true");
        return Response.json({ result: "ok" });
      }
      if (url.endsWith("/raw/upload")) {
        const publicId = form.get("public_id");
        assert.match(String(publicId), /^service-orders\/[0-9a-f-]+\.pdf$/);
        assert.equal(form.get("type"), "authenticated");
        assert.equal(
          form.get("overwrite"),
          existingPublicId ? "true" : "false",
        );
        if (existingPublicId) {
          assert.equal(publicId, existingPublicId);
          assert.equal(form.get("invalidate"), "true");
        }
        return Response.json({
          asset_id: "asset-sintetico",
          public_id: publicId,
          secure_url: "https://res.cloudinary.com/documento",
        });
      }
      assert.ok(url.endsWith("/asset/download"));
      assert.equal(form.get("asset_id"), "asset-sintetico");
      return new Response(Uint8Array.from(bytes));
    },
  );
  const cloud = new CloudinaryDocuments();
  const asset = await cloud.upload("service-orders", {
    bytes,
    fileName: "teste.pdf",
    mimeType: "application/pdf",
  });
  assert.deepEqual(
    await cloud.download(asset.cloudAssetId, bytes.length),
    bytes,
  );
  await assert.rejects(
    () => cloud.download(asset.cloudAssetId, bytes.length + 1),
    /incompleto ou inválido/,
  );
  existingPublicId = asset.cloudPublicId;
  const replaced = await cloud.upload(
    "service-orders",
    { bytes, fileName: "novo.pdf", mimeType: "application/pdf" },
    existingPublicId,
  );
  assert.equal(replaced.cloudPublicId, existingPublicId);
  await cloud.removeUnlinked(existingPublicId);
  assert.equal(mock.mock.callCount(), 5);
});

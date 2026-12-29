import test from "node:test";
import assert from "node:assert/strict";
import { contractDraft } from "../src/modules/quotations/application/contract-draft";
import { contractPdf } from "../src/modules/quotations/infrastructure/contract-pdf";
import { calculate } from "../src/modules/quotations/domain/quotation";
import type {
  Quotation,
  Revision,
} from "../src/modules/quotations/application/quotation.repository";
const id = "11111111-1111-4111-8111-111111111111";
const payload = {
  ...calculate({
    title: "Pavimentação de demonstração",
    validUntil: "2099-12-31",
    terms: "Pagamento combinado em duas parcelas.",
    internalNotes: "SEGREDO_INTERNO",
    items: [
      {
        catalogId: id,
        description: "Assentamento de pavers",
        unit: "M2",
        quantity: "120",
        unitPrice: "48.00",
        unitCost: "31.00",
      },
    ],
  }),
  customer: {
    name: "Cliente de demonstração",
    document: "Documento de demonstração",
    street: "Rua de demonstração",
    number: "10",
    city: "Sombrio",
    state: "SC",
  },
  opportunityTitle: null,
};
const revision: Revision = {
  revision: 1,
  payload,
  approvedAt: new Date("2026-12-28T10:00:00Z"),
  createdAt: new Date(),
  actorName: "Teste",
};
const quote: Quotation = {
  id,
  number: 12,
  title: payload.title,
  partyId: null,
  customerName: "Cliente de demonstração",
  opportunityId: null,
  status: "APPROVED",
  currentRevision: 1,
  version: 1,
  revisions: [revision],
};
test("contrato usa revisão aprovada, dados RN e escopo sem notas/custos internos ou assinaturas copiadas", async () => {
  const draft = contractDraft(quote, {
    legalName: "Contratada de teste LTDA",
    tradeName: "Contratada de teste",
    document: "55.555.555/0001-55",
    address: "Rua de teste, 1",
  });
  assert.ok(draft.text.includes("55.555.555/0001-55"));
  assert.equal(draft.formDefaults.contractorName, "Contratada de teste LTDA");
  assert.equal(draft.formDefaults.contractorAddress, "Rua de teste, 1");
  assert.ok(draft.text.includes("nome fantasia Contratada de teste"));
  assert.ok(draft.text.includes("120 m²"));
  assert.ok(draft.text.includes("R$ 5.760,00"));
  assert.ok(!draft.text.includes("SEGREDO_INTERNO"));
  assert.ok(!draft.text.includes("31,00"));
  assert.ok(!draft.text.includes("Resort dos Canyons"));
  assert.ok(draft.missing.includes("local de execução e área de intervenção"));
  const pdf = await contractPdf(draft);
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(
    (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length >= 2,
  );
});
test("contrato bloqueia revisão atual sem aprovação e situações incompatíveis", () => {
  for (const status of ["DRAFT", "REVIEW", "CANCELED", "REJECTED"] as const)
    assert.throws(() => contractDraft({ ...quote, status }));
  assert.throws(() =>
    contractDraft({ ...quote, revisions: [{ ...revision, approvedAt: null }] }),
  );
  assert.throws(() => contractDraft({ ...quote, currentRevision: 2 }));
  for (const status of ["APPROVED", "SENT", "ACCEPTED"] as const)
    assert.doesNotThrow(() => contractDraft({ ...quote, status }));
});

test("contrato sinaliza dados empresariais ausentes e mantém o formulário em branco", () => {
  const draft = contractDraft(quote, {
    legalName: " ",
    document: "",
    address: "\t",
  });
  assert.deepEqual(draft.missing.slice(0, 3), [
    "razão social da contratada",
    "CNPJ da contratada",
    "endereço da contratada",
  ]);
  assert.equal(draft.formDefaults.contractorName, undefined);
  assert.equal(draft.formDefaults.contractorDocument, undefined);
  assert.equal(draft.formDefaults.contractorAddress, undefined);
  assert.ok(!draft.text.includes("nome fantasia"));
});

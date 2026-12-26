import { ManageQuotations } from '../src/modules/quotations/application/manage-quotations';
import type { QuotationRepository } from '../src/modules/quotations/application/quotation.repository';
import type { CustomerDirectory } from '../src/modules/parties/parties.contract';
import type { OpportunityDirectory } from '../src/modules/crm/crm.contract';
import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalPdf, proposalRecords } from '../src/modules/quotations/infrastructure/proposal-pdf';
import { calculate } from '../src/modules/quotations/domain/quotation';
import type { Quotation, Revision } from '../src/modules/quotations/application/quotation.repository';
const id = '11111111-1111-4111-8111-111111111111';
const payload = { ...calculate({ title: 'Pavimentação de acesso residencial', partyId: id, validUntil: '2099-12-31', terms: 'Pagamento em duas parcelas. Entrega e execução conforme programação acordada com o cliente.', items: [{ catalogId: id, description: 'Assentamento de pavers com acabamento', unit: 'M2', quantity: '120', unitPrice: '48.00', unitCost: '31.00' }] }), customer: { name: 'Cliente de demonstração', city: 'São José', state: 'SC' }, opportunityTitle: null };
const revision: Revision = { revision: 1, payload, approvedAt: new Date('2026-12-18T12:00:00Z'), createdAt: new Date(), actorName: 'Equipe RN' };
const quote: Quotation = { id, number: 12, title: payload.title, partyId: id, customerName: 'Cliente de demonstração', opportunityId: null, status: 'APPROVED', currentRevision: 1, version: 2, revisions: [revision], approvalRecords: [{ action: 'status.APPROVED', actorName: 'Equipe RN', revision: 1, createdAt: revision.approvedAt! }] };
test('PDF usa somente aprovações e aceites da própria revisão', () => {
  assert.ok(proposalRecords(quote, revision).approval);
  assert.equal(proposalRecords(quote, revision).acceptance, undefined);
  const accepted = { ...quote, approvalRecords: [...quote.approvalRecords!, { action: 'status.ACCEPTED', actorName: 'Equipe RN', revision: 2, createdAt: new Date() }] };
  assert.equal(proposalRecords(accepted, revision).acceptance, undefined);
  accepted.approvalRecords[1].revision = 1;
  assert.ok(proposalRecords(accepted, revision).acceptance);
});
test('PDF gera documentos válidos para proposta curta e multipágina', async () => {
  for (const count of [1, 60]) {
    const rev = structuredClone(revision);
    rev.payload.items = Array.from({ length: count }, (_, index) => ({ ...payload.items[0], description: `${index + 1}. Assentamento e acabamento de pavimentação com preparação da base` }));
    rev.payload.internalNotes = 'SEGREDO_INTERNO';
    const pdf = await proposalPdf(quote, rev);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.length > 2000);
  }
});

test('PDF de orçamento gerado não exige aprovação nem inventa assinaturas', async () => {
  const draft = { ...revision, approvedAt: null };
  const current = { ...quote, status: 'DRAFT' as const, approvalRecords: [], revisions: [draft] };
  const service = new ManageQuotations({ find: async () => current } as unknown as QuotationRepository, {} as CustomerDirectory, {} as OpportunityDirectory);
  const proposal = await service.proposal(current.id, 1);
  assert.equal(proposal.revision.approvedAt, null);
  assert.equal(proposalRecords(current, draft).approval, undefined);
  assert.equal(proposalRecords(current, draft).acceptance, undefined);
  await assert.rejects(() => service.proposal(current.id, 2));
  assert.equal((await proposalPdf(current, draft)).subarray(0, 5).toString(), '%PDF-');
});

 test('proposta curta com máquina mantém condições e assinaturas na mesma folha', async () => {
  const rev = structuredClone(revision);
  rev.approvedAt = null;
  rev.payload.resourceEstimates = [{ assetId: id, name: 'Trator', identifier: 'ABC1D23', kind: 'machine', fuelType: 'diesel', hours: '4.000', hoursPerLiter: '4.000', metersPerLiter: '20.000', hourlyRate: '150.00', amount: '600.00', fuelLiters: '1.000', meters: '20.000' }];
  rev.payload.resourceTotal = '600.00';
  rev.payload.subtotal = '6360.00';
  rev.payload.total = '6360.00';
  const pdf = await proposalPdf(quote, rev);
  assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length, 1);
 });

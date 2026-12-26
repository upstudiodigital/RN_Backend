import test from 'node:test';
import assert from 'node:assert/strict';
import { ManageQuotations } from '../src/modules/quotations/application/manage-quotations';
import type { QuotationRepository, Quotation } from '../src/modules/quotations/application/quotation.repository';
import type { CustomerDirectory } from '../src/modules/parties/parties.contract';
import type { OpportunityDirectory } from '../src/modules/crm/crm.contract';
const actor = { id: 'user', name: 'Teste' };
test('exclusão aceita somente rascunho/cancelado e rejeita versão desatualizada ou ausente', async () => {
  for (const status of ['DRAFT','REVIEW','APPROVED','SENT','ACCEPTED','REJECTED','CANCELED'] as const) {
    let removed = false;
    const repo = { find: async () => ({ id: 'quote', version: 2, status } as Quotation), remove: async () => { removed = true; } } as unknown as QuotationRepository;
    const service = new ManageQuotations(repo, {} as CustomerDirectory, {} as OpportunityDirectory);
    await assert.rejects(()=>service.remove('quote', 1, actor), /alterado/);
    if (['DRAFT','CANCELED'].includes(status)) assert.deepEqual(await service.remove('quote', 2, actor), {deleted:true});
    else await assert.rejects(()=>service.remove('quote', 2, actor), /rascunho ou cancelados/);
    assert.equal(removed, ['DRAFT','CANCELED'].includes(status));
  }
  const service = new ManageQuotations({find:async()=>null} as unknown as QuotationRepository, {} as CustomerDirectory, {} as OpportunityDirectory);
  await assert.rejects(()=>service.remove('missing',0,actor), /não encontrado/);
});

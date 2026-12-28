import test from 'node:test';
import assert from 'node:assert/strict';
import { contractOverdue, recordInput } from '../src/modules/financial/domain/financial';
const input = {kind:'contract',title:'Contrato teste',notes:''};
test('contratos aceitam somente estados proprios, outros registros preservam seus estados', () => {
 for (const status of ['active','review','approved','signed','canceled']) assert.equal(recordInput({...input,status}).status,status);
 for (const status of ['draft','completed','pending']) assert.throws(()=>recordInput({...input,status}));
 assert.equal(recordInput({...input,kind:'invoice',status:'draft'}).status,'draft');
 assert.throws(()=>recordInput({...input,kind:'invoice',status:'signed'}));
});
test('atraso usa prazo vencido, preserva cancelamento e nao afeta outros modulos', () => {
 assert.equal(contractOverdue('contract','signed','2026-12-28','2026-12-29'),true);
 assert.equal(contractOverdue('contract','active','2026-12-29','2026-12-29'),false);
 assert.equal(contractOverdue('contract','canceled','2026-12-28','2026-12-29'),false);
 assert.equal(contractOverdue('contract','review',null,'2026-12-29'),false);
 assert.equal(contractOverdue('invoice','active','2026-12-28','2026-12-29'),false);
});

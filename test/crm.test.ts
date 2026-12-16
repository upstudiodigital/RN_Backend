import test from 'node:test';
import assert from 'node:assert/strict';
import { assertTransition, CrmError } from '../src/modules/crm/domain/crm';
import { amount, calendarDate, opportunityInput } from '../src/modules/crm/domain/validation';
test('funil: exige avanço permitido, cliente no ganho e motivos de perda/reabertura', () => {
  assert.doesNotThrow(() => assertTransition('NEW', 'QUALIFIED', null, false));
  assert.throws(() => assertTransition('NEW', 'WON', null, true), CrmError);
  assert.throws(() => assertTransition('NEGOTIATION', 'WON', null, false), CrmError);
  assert.doesNotThrow(() => assertTransition('NEGOTIATION', 'WON', null, true));
  assert.throws(() => assertTransition('QUALIFIED', 'LOST', null, false), CrmError);
  assert.throws(() => assertTransition('WON', 'NEGOTIATION', null, true), CrmError);
  assert.doesNotThrow(() => assertTransition('LOST', 'NEW', 'Retomar conversa com cliente', false));
});
test('estimativa decimal e prazo preservam centavos e rejeitam formatos inválidos', () => {
  assert.equal(amount('123456789012.30'), '123456789012.30'); assert.equal(amount('0.1'), '0.10');
  for (const invalid of [0.1, '-1', '10,20', '1e3', '10.999', '1234567890123.00']) assert.throws(() => amount(invalid), CrmError);
  assert.equal(calendarDate('2028-02-29'), '2028-02-29'); assert.throws(() => calendarDate('2026-02-29'), CrmError); assert.throws(() => calendarDate('2026-12-12T15:00:00Z'), CrmError);
});
test('lead sem cadastro precisa de contato, e estágio não pode ser injetado no formulário', () => {
  const actor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const input = { title: 'Pavimentação', interest: 'PAVING', source: 'WHATSAPP', contactName: 'Pessoa teste', email: ' CONTATO@EXAMPLE.TEST ' };
  const result = opportunityInput(input, actor); assert.equal(result.email, 'contato@example.test'); assert.equal(result.ownerId, actor);
  assert.throws(() => opportunityInput({ ...input, email: '' }, actor), CrmError);
  assert.throws(() => opportunityInput({ ...input, stage: 'WON' }, actor), CrmError);
});

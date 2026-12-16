import test from 'node:test';
import assert from 'node:assert/strict';
import { validDocument } from '../src/modules/parties/domain/document';
import { normalizeParty } from '../src/modules/parties/domain/normalize-party';
import { PartyError } from '../src/modules/parties/domain/party';

test('CPF e CNPJ: dígitos verificadores, formato numérico e exemplo alfanumérico da Receita', () => {
  assert.equal(validDocument('52998224725', 'INDIVIDUAL'), true);
  assert.equal(validDocument('52998224726', 'INDIVIDUAL'), false);
  assert.equal(validDocument('11111111111', 'INDIVIDUAL'), false);
  assert.equal(validDocument('11222333000181', 'COMPANY'), true);
  assert.equal(validDocument('12ABC34501DE35', 'COMPANY'), true);
  assert.equal(validDocument('12ABC34501DE36', 'COMPANY'), false);
  assert.equal(validDocument('52998224725', 'COMPANY'), false);
});
test('cadastro normaliza documento/contatos e exige ao menos um relacionamento', () => {
  const input = { name: '  Empresa de teste  ', personType: 'COMPANY', document: '12.abc.345/01de-35', customer: true, supplier: true, active: true, email: ' CONTATO@EXAMPLE.TEST ', phone: '+55 (48) 99999-0000', postalCode: '88960-000', state: 'sc' };
  const normalized = normalizeParty(input);
  assert.equal(normalized.document, '12ABC34501DE35'); assert.equal(normalized.name, 'Empresa de teste');
  assert.equal(normalized.email, 'contato@example.test'); assert.equal(normalized.phone, '5548999990000'); assert.equal(normalized.state, 'SC');
  assert.throws(() => normalizeParty({ ...input, customer: false, supplier: false }), PartyError);
  assert.throws(() => normalizeParty({ ...input, document: 'qualquer coisa' }), PartyError);
  assert.throws(() => normalizeParty({ ...input, postalCode: '123' }), PartyError);
  assert.throws(() => normalizeParty({ ...input, state: 'XX' }), PartyError);
  assert.throws(() => normalizeParty({ ...input, unrecognized: true }), PartyError);
  assert.equal(normalizeParty({ ...input, document: '' }).document, null);
});

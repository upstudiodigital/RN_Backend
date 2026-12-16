import test from 'node:test';
import assert from 'node:assert/strict';
import { initialPasswordMinLength } from '../src/modules/identity/domain/bootstrap-policy';
test('exceção de senha inicial curta exige opt-in, desenvolvimento e banco RN local', () => {
  const local = { nodeEnv: 'development', allowShort: 'true', databaseURL: 'postgresql://user:placeholder@127.0.0.1:55432/rn_admin_local' };
  assert.equal(initialPasswordMinLength(local), 6);
  assert.equal(initialPasswordMinLength({ ...local, nodeEnv: 'production' }), 16);
  assert.equal(initialPasswordMinLength({ ...local, allowShort: undefined }), 16);
  assert.equal(initialPasswordMinLength({ ...local, databaseURL: 'postgresql://user:placeholder@remote.example/rn_admin_local' }), 16);
  assert.equal(initialPasswordMinLength({ ...local, databaseURL: 'postgresql://user:placeholder@localhost/outra_empresa' }), 16);
  assert.equal(initialPasswordMinLength({ ...local, databaseURL: 'inválida' }), 16);
});

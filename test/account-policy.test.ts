import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountError, assertAccessChange } from '../src/modules/identity/domain/accounts';

test('regras de acesso preservam o próprio administrador e o último administrador ativo', () => {
  const current = { id: 'a', role: 'ADMIN' as const, active: true };
  assert.throws(() => assertAccessChange('a', current, { role: 'ADMIN', active: false }, 2), (e) => e instanceof AccountError && e.code === 'SELF_ACCESS');
  assert.throws(() => assertAccessChange('b', current, { role: 'COMMERCIAL', active: true }, 1), (e) => e instanceof AccountError && e.code === 'LAST_ADMIN');
  assert.doesNotThrow(() => assertAccessChange('b', current, { role: 'COMMERCIAL', active: true }, 2));
});

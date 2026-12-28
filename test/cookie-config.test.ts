import test from 'node:test';
import assert from 'node:assert/strict';
import { cookieOptions } from '../src/modules/identity/presentation/config';

test('cookie de produção permite sessão entre sites somente por HTTPS', () => {
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.deepEqual(cookieOptions(), { httpOnly: true, secure: true, sameSite: 'none', path: '/api/v1' });
    process.env.NODE_ENV = 'development';
    assert.equal(cookieOptions().sameSite, 'strict');
    assert.equal(cookieOptions().secure, false);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
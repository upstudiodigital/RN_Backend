import 'reflect-metadata';
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';
import { SafeExceptionFilter } from '../src/shared/infrastructure/safe-exception.filter';
import { ScryptPasswords } from '../src/modules/identity/infrastructure/scrypt-passwords';

test('PostgreSQL local: readiness, persistência, login, logout e auditoria', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  // Recusa qualquer banco externo ou não explicitamente dedicado ao desenvolvimento RN.
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'Teste permitido apenas em localhost');
  assert.ok(['/rn_admin_local', '/rn_admin_test'].includes(url.pathname), 'Banco não autorizado para teste local');
  const prisma = new PrismaService();
  const db = prisma.getClient();
  const id = randomUUID();
  const email = `integration-${id}@example.test`;
  const password = randomBytes(32).toString('hex');
  let seeded = false;
  let app: INestApplication | undefined;
  try {
    await db.user.create({ data: { id, email, name: 'Teste de integração temporário', passwordHash: await new ScryptPasswords().hash(password), role: 'ADMIN' } });
    seeded = true;
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.use(cookieParser()); app.useGlobalFilters(new SafeExceptionFilter()); app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    assert.equal((await fetch(`${base}/health/ready`)).status, 200);
    const headers = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };
    const login = await fetch(`${base}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 204);
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const sessionResponse = await fetch(`${base}/auth/me`, { headers: { cookie } });
    assert.equal(sessionResponse.status, 200);
    const session = await sessionResponse.json() as { user: { id: string }; csrfToken: string };
    assert.equal(session.user.id, id);
    const stored = await db.session.findMany({ where: { userId: id } });
    assert.equal(stored.length, 1);
    assert.notEqual(stored[0].tokenHash, cookie.split('=')[1]);
    assert.equal((await fetch(`${base}/identity/roles`, { headers: { cookie } })).status, 200);
    const logout = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { ...headers, cookie, 'x-csrf-token': session.csrfToken } });
    assert.equal(logout.status, 204);
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie } })).status, 401);
    assert.ok((await db.session.findUniqueOrThrow({ where: { id: stored[0].id } })).revokedAt);
    const actions = (await db.auditEvent.findMany({ where: { userId: id } })).map((event) => event.action);
    assert.ok(actions.includes('identity.login.succeeded'));
    assert.ok(actions.includes('identity.logout'));
  } finally {
    await app?.close();
    if (seeded) {
      // Remove somente registros identificados pelo UUID criado neste teste.
      await db.$transaction([
        db.auditEvent.deleteMany({ where: { userId: id } }),
        db.session.deleteMany({ where: { userId: id } }),
        db.user.delete({ where: { id } }),
      ]);
    }
    await prisma.onModuleDestroy();
  }
});

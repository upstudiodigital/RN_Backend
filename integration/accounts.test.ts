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
import { ManageAccounts } from '../src/modules/identity/application/manage-accounts';
import { AccountError } from '../src/modules/identity/domain/accounts';

test('gestão de contas em PostgreSQL: permissões, versões, troca obrigatória, revogação e concorrência', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  assert.ok(['/rn_admin_local', '/rn_admin_test'].includes(url.pathname));
  const prisma = new PrismaService();
  const db = prisma.getClient();
  const run = randomUUID();
  const adminId = randomUUID();
  const secondId = randomUUID();
  const adminEmail = `admin-${run}@example.test`;
  const staffEmail = `staff-${run}@example.test`;
  const adminPassword = randomBytes(24).toString('hex');
  const temporary = randomBytes(24).toString('hex');
  const personal = randomBytes(24).toString('hex');
  const reset = randomBytes(24).toString('hex');
  const finalPassword = randomBytes(24).toString('hex');
  let app: INestApplication | undefined;
  const ids = [adminId, secondId];
  const headers = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };
  try {
    await db.user.create({ data: { id: adminId, name: 'Administrador sintético', email: adminEmail, role: 'ADMIN', passwordHash: await new ScryptPasswords().hash(adminPassword) } });
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.use(cookieParser()); app.useGlobalFilters(new SafeExceptionFilter()); app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    async function login(email: string, password: string) {
      const response = await fetch(`${base}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email, password }) });
      assert.equal(response.status, 204);
      const cookie = response.headers.get('set-cookie')!.split(';')[0];
      const session = await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json() as { user: { role: string; mustChangePassword: boolean }; csrfToken: string };
      return { cookie, session, headers: { ...headers, cookie, 'x-csrf-token': session.csrfToken } };
    }
    const admin = await login(adminEmail, adminPassword);
    assert.equal((await fetch(`${base}/identity/users`)).status, 401);
    const payload = { name: 'Pessoa de teste', email: staffEmail, role: 'COMMERCIAL', password: temporary };
    assert.equal((await fetch(`${base}/identity/users`, { method: 'POST', headers: { ...headers, cookie: admin.cookie }, body: JSON.stringify(payload) })).status, 403);
    const created = await fetch(`${base}/identity/users`, { method: 'POST', headers: admin.headers, body: JSON.stringify(payload) });
    assert.equal(created.status, 201);
    const staff = await created.json() as { id: string; version: number; mustChangePassword: boolean; passwordHash?: string };
    ids.push(staff.id);
    assert.equal(staff.mustChangePassword, true); assert.equal(staff.passwordHash, undefined);
    assert.equal((await fetch(`${base}/identity/users`, { method: 'POST', headers: admin.headers, body: JSON.stringify(payload) })).status, 409);
    const paged = await fetch(`${base}/identity/users?search=${encodeURIComponent(staffEmail)}&pageSize=1`, { headers: { cookie: admin.cookie } });
    const page = await paged.json() as { total: number; items: unknown[] };
    assert.equal(page.total, 1); assert.equal(page.items.length, 1);
    const patches = await Promise.all(['Pessoa A', 'Pessoa B'].map((name) => fetch(`${base}/identity/users/${staff.id}`, { method: 'PATCH', headers: admin.headers, body: JSON.stringify({ name, email: staffEmail, role: 'COMMERCIAL', active: true, version: 0 }) })));
    assert.deepEqual(patches.map((r) => r.status).sort(), [200, 409]);
    const self = await db.user.findUniqueOrThrow({ where: { id: adminId } });
    assert.equal((await fetch(`${base}/identity/users/${adminId}`, { method: 'PATCH', headers: admin.headers, body: JSON.stringify({ name: self.name, email: self.email, role: 'ADMIN', active: false, version: self.version }) })).status, 409);
    const first = await login(staffEmail, temporary);
    assert.equal(first.session.user.mustChangePassword, true);
    assert.equal((await fetch(`${base}/identity/users`, { headers: { cookie: first.cookie } })).status, 403);
    assert.equal((await fetch(`${base}/auth/password`, { method: 'POST', headers: first.headers, body: JSON.stringify({ currentPassword: temporary, newPassword: personal }) })).status, 204);
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie: first.cookie } })).status, 401);
    const second = await login(staffEmail, personal);
    assert.equal(second.session.user.mustChangePassword, false);
    assert.equal((await fetch(`${base}/identity/users`, { headers: { cookie: second.cookie } })).status, 403);
    assert.equal((await fetch(`${base}/identity/audit`, { headers: { cookie: second.cookie } })).status, 403);
    const beforeRole = await db.user.findUniqueOrThrow({ where: { id: staff.id } });
    assert.equal((await fetch(`${base}/identity/users/${staff.id}`, { method: 'PATCH', headers: admin.headers, body: JSON.stringify({ name: beforeRole.name, email: staffEmail, role: 'FINANCE', active: true, version: beforeRole.version }) })).status, 200);
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie: second.cookie } })).status, 401);
    const third = await login(staffEmail, personal);
    assert.equal(third.session.user.role, 'FINANCE');
    const beforeReset = await db.user.findUniqueOrThrow({ where: { id: staff.id } });
    assert.equal((await fetch(`${base}/identity/users/${staff.id}/reset-password`, { method: 'POST', headers: admin.headers, body: JSON.stringify({ version: beforeReset.version, password: reset }) })).status, 204);
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie: third.cookie } })).status, 401);
    const fourth = await login(staffEmail, reset);
    assert.equal(fourth.session.user.mustChangePassword, true);
    assert.equal((await fetch(`${base}/auth/password`, { method: 'POST', headers: fourth.headers, body: JSON.stringify({ currentPassword: reset, newPassword: finalPassword }) })).status, 204);
    const persisted = await db.user.findUniqueOrThrow({ where: { id: staff.id } });
    assert.equal(await new ScryptPasswords().verify(finalPassword, persisted.passwordHash), true);
    assert.equal(persisted.mustChangePassword, false);
    assert.equal((await fetch(`${base}/identity/users/${staff.id}`, { method: 'PATCH', headers: admin.headers, body: JSON.stringify({ name: persisted.name, email: staffEmail, role: persisted.role, active: false, version: persisted.version }) })).status, 200);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: staff.id } })).active, false);
    const history = await fetch(`${base}/identity/audit?action=identity.password.reset`, { headers: { cookie: admin.cookie } });
    assert.equal(history.status, 200);
    const historyText = await history.text();
    assert.equal(historyText.includes(reset), false); assert.equal(historyText.includes('passwordHash'), false); assert.ok(historyText.includes(staff.id));
    // Dois administradores tentam retirar o perfil um do outro ao mesmo tempo.
    await db.user.create({ data: { id: secondId, name: 'Segundo admin sintético', email: `second-${run}@example.test`, role: 'ADMIN', passwordHash: self.passwordHash } });
    const manager = app.get(ManageAccounts);
    const results = await Promise.allSettled([
      manager.update(adminId, secondId, { name: 'Segundo admin sintético', email: `second-${run}@example.test`, role: 'COMMERCIAL', active: true, version: 0 }),
      manager.update(secondId, adminId, { name: self.name, email: self.email, role: 'COMMERCIAL', active: true, version: 0 }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const failure = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    assert.ok(failure.reason instanceof AccountError);
    assert.equal(await db.user.count({ where: { id: { in: [adminId, secondId] }, role: 'ADMIN', active: true } }), 1);
  } finally {
    await app?.close();
    await db.$transaction([
      db.auditEvent.deleteMany({ where: { OR: [{ userId: { in: ids } }, { targetUserId: { in: ids } }] } }),
      db.session.deleteMany({ where: { userId: { in: ids } } }),
      db.user.deleteMany({ where: { id: { in: ids } } }),
    ]);
    await prisma.onModuleDestroy();
  }
});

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
import { CloudinaryDocuments } from '../src/shared/infrastructure/cloudinary-documents';
import { SafeExceptionFilter } from '../src/shared/infrastructure/safe-exception.filter';
import { ScryptPasswords } from '../src/modules/identity/infrastructure/scrypt-passwords';

test('cadastro: multipart salva avatar, GET reflete URL e exclusão preserva próprio usuário', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  assert.ok(['/rn_admin_local', '/rn_admin_test'].includes(url.pathname));
  const prisma = new PrismaService(); const db = prisma.getClient();
  const run = randomUUID(); const adminId = randomUUID(); const ids = [adminId];
  const password = randomBytes(24).toString('hex');
  const email = `media-${run}@example.test`;
  const photoUrl = 'https://res.cloudinary.com/test/raw/authenticated/v1/users/avatar.png';
  const removed: string[] = [];
  let uploads = 0; let fail = true;
  const cloud = {
    upload: async (_folder: string, image: { bytes: Buffer }, previous?: string) => {
      uploads++; assert.ok(image.bytes.length > 8);
      if (fail) throw new Error('Falha simulada no provedor');
      assert.equal(previous, uploads > 2 ? 'users/avatar.png' : undefined);
      return { cloudAssetId: 'synthetic-asset', cloudPublicId: 'users/avatar.png', cloudUrl: photoUrl };
    },
    deliveryUrl: (value?: string | null) => value ?? null,
    removeUnlinked: async (id: string) => { removed.push(id); },
  };
  let app: INestApplication | undefined;
  try {
    await db.user.create({ data: { id: adminId, name: 'Admin de teste', email, role: 'ADMIN', passwordHash: await new ScryptPasswords().hash(password) } });
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(CloudinaryDocuments).useValue(cloud).compile();
    app = module.createNestApplication(); app.use(cookieParser()); app.useGlobalFilters(new SafeExceptionFilter()); app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1'); const base = `${await app.getUrl()}/api/v1`;
    const origin = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };
    const login = await fetch(`${base}/auth/login`, { method: 'POST', headers: origin, body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 204); const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const session = await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json() as { csrfToken: string };
    const headers = { ...origin, cookie, 'x-csrf-token': session.csrfToken };
    const created = await fetch(`${base}/identity/users`, { method: 'POST', headers, body: JSON.stringify({ name: `Funcionario ${run}`, role: 'EMPLOYEE', phone: '(48) 99999-1234', phoneCountry: '55' }) });
    assert.equal(created.status, 201); const account = await created.json() as { id: string }; ids.push(account.id);
    async function upload() {
      const body = new FormData();
      const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=', 'base64');
      body.set('file', new Blob([bytes], { type: 'image/png' }), 'avatar.png');
      return fetch(`${base}/identity/users/${account.id}/photo`, { method: 'POST', headers: { origin: origin.origin, cookie, 'x-csrf-token': session.csrfToken }, body });
    }
    assert.equal((await upload()).status, 503);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: account.id } })).photoUrl, null);
    fail = false; const saved = await upload(); assert.equal(saved.status, 201);
    assert.equal((await saved.json() as { photoUrl: string }).photoUrl, photoUrl);
    assert.equal((await upload()).status, 201);
    const list = await (await fetch(`${base}/identity/users?search=${run}`, { headers })).json() as { items: { id: string; version: number; photoUrl: string; phone: string }[] };
    const row = list.items.find(item => item.id === account.id)!;
    assert.equal(row.photoUrl, photoUrl); assert.equal(row.phone, '48999991234');
    const self = await db.user.findUniqueOrThrow({ where: { id: adminId } });
    assert.equal((await fetch(`${base}/identity/users/${adminId}`, { method: 'DELETE', headers, body: JSON.stringify({ version: self.version }) })).status, 409);
    assert.equal((await fetch(`${base}/identity/users/${account.id}`, { method: 'DELETE', headers, body: JSON.stringify({ version: row.version }) })).status, 204);
    assert.deepEqual(removed, ['users/avatar.png']);
    const after = await (await fetch(`${base}/identity/users?search=${run}`, { headers })).json() as { items: { id: string }[] };
    assert.ok(!after.items.some(item => item.id === account.id));
    const deleted = await db.user.findUniqueOrThrow({ where: { id: account.id } });
    assert.ok(deleted.deletedAt); assert.equal(deleted.active, false); assert.equal(deleted.photoUrl, null);
  } finally {
    await app?.close();
    await db.auditEvent.deleteMany({ where: { OR: [{ userId: { in: ids } }, { targetUserId: { in: ids } }] } });
    await db.session.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.onModuleDestroy();
  }
});


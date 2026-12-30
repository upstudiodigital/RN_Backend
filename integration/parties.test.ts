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
import { validDocument } from '../src/modules/parties/domain/document';
import type { Party } from '../src/modules/parties/domain/party';

test('clientes/fornecedores em PostgreSQL: CRUD, duplicidade, histórico, versões e autorização', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname)); assert.ok(['/rn_admin_local', '/rn_admin_test'].includes(url.pathname));
  const prisma = new PrismaService();
  const db = prisma.getClient();
  const run = randomUUID();
  const actors = [randomUUID(), randomUUID(), randomUUID()];
  const partyIds: string[] = [];
  const password = randomBytes(24).toString('hex');
  const baseDoc = randomBytes(6).toString('hex').toUpperCase();
  const document = Array.from({ length: 100 }, (_, i) => baseDoc + String(i).padStart(2, '0')).find((candidate) => validDocument(candidate, 'COMPANY'))!;
  const masked = `${document.slice(0, 2)}.${document.slice(2, 5)}.${document.slice(5, 8)}/${document.slice(8, 12)}-${document.slice(12)}`;
  let app: INestApplication | undefined;
  const origin = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };
  try {
    const hash = await new ScryptPasswords().hash(password);
    for (const [index, role] of (['COMMERCIAL', 'FINANCE', 'FACTORY'] as const).entries()) await db.user.create({ data: { id: actors[index], email: `parties-${index}-${run}@example.test`, name: `Perfil sintético ${role}`, role, passwordHash: hash } });
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication(); app.use(cookieParser()); app.useGlobalFilters(new SafeExceptionFilter()); app.setGlobalPrefix('api/v1'); await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    async function login(index: number) {
      const response = await fetch(`${base}/auth/login`, { method: 'POST', headers: origin, body: JSON.stringify({ email: `parties-${index}-${run}@example.test`, password }) }); assert.equal(response.status, 204);
      const cookie = response.headers.get('set-cookie')!.split(';')[0];
      const { csrfToken } = await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json() as { csrfToken: string };
      return { ...origin, cookie, 'x-csrf-token': csrfToken };
    }
    const commercial = await login(0); const finance = await login(1); const factory = await login(2);
    assert.equal((await fetch(`${base}/parties`)).status, 401);
    assert.equal((await fetch(`${base}/parties`, { headers: factory })).status, 403);
    assert.equal((await fetch(`${base}/parties`, { headers: finance })).status, 200);
    const input = { name: `Empresa sintética ${run}`, personType: 'COMPANY', document: masked.toLowerCase(), customer: true, supplier: true, active: true, email: `contato-${run}@example.test`, phone: '(48) 99999-0000', city: 'Sombrio', state: 'sc', postalCode: '88960-000', street: 'Rua de teste', number: '100' };
    assert.equal((await fetch(`${base}/parties`, { method: 'POST', headers: finance, body: JSON.stringify(input) })).status, 403);
    assert.equal((await fetch(`${base}/parties`, { method: 'POST', headers: { ...origin, cookie: commercial.cookie }, body: JSON.stringify(input) })).status, 403);
    assert.equal((await fetch(`${base}/parties`, { method: 'POST', headers: commercial, body: JSON.stringify({ ...input, customer: false, supplier: false }) })).status, 400);
    const created = await fetch(`${base}/parties`, { method: 'POST', headers: commercial, body: JSON.stringify(input) }); assert.equal(created.status, 201);
    const party = await created.json() as Party; partyIds.push(party.id);
    assert.equal(party.document, document); assert.equal(party.state, 'SC'); assert.equal(party.phone, '48999990000');
    assert.equal((await fetch(`${base}/parties`, { method: 'POST', headers: commercial, body: JSON.stringify({ ...input, document }) })).status, 409);
    for (const kind of ['customer', 'supplier']) {
      const list = await (await fetch(`${base}/parties?kind=${kind}&search=${encodeURIComponent(masked)}&pageSize=1`, { headers: commercial })).json() as { total: number; items: Party[] };
      assert.equal(list.total, 1); assert.equal(list.items[0].id, party.id);
    }
    const updates = await Promise.all(['Cidade A', 'Cidade B'].map((city) => fetch(`${base}/parties/${party.id}`, { method: 'PUT', headers: commercial, body: JSON.stringify({ ...input, city, version: 0 }) })));
    assert.deepEqual(updates.map((response) => response.status).sort(), [200, 409]);
    const current = await db.party.findUniqueOrThrow({ where: { id: party.id } });
    const deactivate = await fetch(`${base}/parties/${party.id}`, { method: 'PUT', headers: commercial, body: JSON.stringify({ ...input, city: current.city, active: false, version: current.version }) }); assert.equal(deactivate.status, 200);
    const inactive = await (await fetch(`${base}/parties?active=false&search=${run}`, { headers: finance })).json() as { total: number }; assert.equal(inactive.total, 1);
    assert.equal((await fetch(`${base}/parties`, { method: 'POST', headers: commercial, body: JSON.stringify(input) })).status, 409, 'inativo continua protegendo documento duplicado');
    const historyResponse = await fetch(`${base}/parties/${party.id}/history`, { headers: finance }); assert.equal(historyResponse.status, 200);
    const history = await historyResponse.json() as { total: number; items: { fields: string[] }[] }; assert.equal(history.total, 3); assert.ok(history.items.some((event) => event.fields.includes('active')));
    const historyText = JSON.stringify(history); assert.equal(historyText.includes(document), false); assert.equal(historyText.includes(input.email), false);
    const archived = await fetch(`${base}/parties/${party.id}`, {
      method: 'DELETE', headers: commercial, body: JSON.stringify({ version: current.version + 1 }),
    });
    assert.equal(archived.status, 204);
    assert.ok((await db.party.findUniqueOrThrow({ where: { id: party.id } })).archivedAt);
    const hidden = await (await fetch(`${base}/parties?search=${run}`, { headers: finance })).json() as { total: number };
    assert.equal(hidden.total, 0);
    assert.equal((await fetch(`${base}/parties?active=qualquer`, { headers: commercial })).status, 400);
    const withoutDocument = await fetch(`${base}/parties`, { method: 'POST', headers: commercial, body: JSON.stringify({ ...input, name: `Sem documento ${run}`, document: '' }) }); assert.equal(withoutDocument.status, 201);
    partyIds.push((await withoutDocument.json() as Party).id);
  } finally {
    await app?.close();
    await db.party.deleteMany({ where: { id: { in: partyIds } } });
    await db.$transaction([db.auditEvent.deleteMany({ where: { userId: { in: actors } } }), db.session.deleteMany({ where: { userId: { in: actors } } }), db.user.deleteMany({ where: { id: { in: actors } } })]);
    await prisma.onModuleDestroy();
  }
});

import 'reflect-metadata';
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';
import { CloudinaryDocuments } from '../src/shared/infrastructure/cloudinary-documents';
import { SafeExceptionFilter } from '../src/shared/infrastructure/safe-exception.filter';
import { ScryptPasswords } from '../src/modules/identity/infrastructure/scrypt-passwords';

test('equipes e OS: líder único, herança, criação idempotente, vínculos avulsos, exclusão e aparência', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  assert.ok(['/rn_admin_local', '/rn_admin_test'].includes(url.pathname));
  const prisma = new PrismaService(); const db = prisma.getClient(); const run = randomUUID();
  const admin = randomUUID(), employee = randomUUID(), employee2 = randomUUID(), assetId = randomUUID();
  const password = randomBytes(24).toString('hex'); const email = `resources-${run}@example.test`;
  const teams: string[] = [], records: string[] = [], orders: string[] = []; const users = [admin, employee, employee2];
  const signedUrl = 'https://res.cloudinary.com/test/raw/authenticated/s--abcdefgh--/v1/wallpapers/synthetic.png';
  let app: INestApplication | undefined;
  try {
    await db.user.create({ data: { id: admin, name: 'Admin sintético', email, role: 'ADMIN', passwordHash: await new ScryptPasswords().hash(password) } });
    await db.user.createMany({ data: [employee, employee2].map((id, i) => ({ id, name: `Pessoa ${i}`, role: 'EMPLOYEE', employee: true, active: true, passwordHash: 'not-a-password' })) });
    await db.inventoryAsset.create({ data: { id: assetId, name: `Máquina ${run}`, identifier: run, kind: 'machine', fuelType: 'diesel', available: true } });
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(CloudinaryDocuments).useValue({ deliveryUrl: (url?: string | null) => url ?? null, upload: async () => ({ cloudAssetId: 'synthetic', cloudPublicId: 'wallpapers/synthetic.png', cloudUrl: signedUrl }), removeUnlinked: async () => {} }).compile();
    app = module.createNestApplication(); app.use(cookieParser()); app.useGlobalFilters(new SafeExceptionFilter()); app.setGlobalPrefix('api/v1'); await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`; const origin = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };
    const login = await fetch(`${base}/auth/login`, { method: 'POST', headers: origin, body: JSON.stringify({ email, password }) }); assert.equal(login.status, 204);
    const cookie = login.headers.get('set-cookie')!.split(';')[0]; const session = await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json() as { csrfToken: string };
    const headers = { ...origin, cookie, 'x-csrf-token': session.csrfToken };
    async function call(path: string, method: string, body?: unknown) { return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    assert.equal((await call('/identity/teams', 'POST', { name: `Inválida ${run}`, active: true, memberIds: [employee, employee2], leaderIds: [employee, employee2] })).status, 400);
    const created = await call('/identity/teams', 'POST', { name: `Equipe ${run}`, active: true, memberIds: [employee, employee2], leaderIds: [employee] }); assert.equal(created.status, 201);
    const team = await created.json() as { id: string }; teams.push(team.id);
    const record = await db.financialRecord.create({ data: { kind: 'contract', title: `Contrato ${run}`, reference: 'CT-TEST', dueDate: new Date('2030-02-10'), status: 'active' } }); records.push(record.id);
    assert.equal((await call(`/financial/records/${record.id}/resources`, 'PUT', { version: 0, teamId: team.id })).status, 204);
    const first = await call(`/service-orders/from-origin/${record.id}`, 'POST', {}); assert.equal(first.status, 201);
    const order = await first.json() as { id: string; team: { id: string }; assignees: { id: string }[] }; orders.push(order.id);
    assert.equal(order.team.id, team.id); assert.equal(order.assignees.length, 2);
    const repeated = await (await call(`/service-orders/from-origin/${record.id}`, 'POST', {})).json() as { id: string }; assert.equal(repeated.id, order.id);
    assert.equal((await call(`/financial/records/${record.id}/resources`, 'PUT', { version: 1, reservations: [{ assetId, startDate: '2030-01-01', endDate: '2030-01-10' }] })).status, 204);
    const list = await (await call('/service-orders?search=' + run, 'GET')).json() as { items: { id: string; equipment: { id: string }[] }[] };
    assert.equal(list.items.find(item => item.id === order.id)!.equipment[0].id, assetId);
    const standalone = await call('/service-orders', 'POST', { number: run, title: `Avulsa ${run}`, description: 'Teste', status: 'open', openedDate: '2029-12-01', dueDate: '2030-02-01', notes: '', originId: null, assigneeIds: [], location: 'Teste', progress: 25 }); assert.equal(standalone.status, 201);
    const standaloneRow = await standalone.json() as { id: string }; orders.push(standaloneRow.id);
    assert.equal((await call(`/service-orders/${standaloneRow.id}/resources`, 'PUT', { version: 0, teamId: team.id })).status, 204);
    assert.equal((await call(`/service-orders/${standaloneRow.id}/resources`, 'PUT', { version: 1, reservations: [{ assetId, startDate: '2030-01-05', endDate: '2030-01-08' }] })).status, 409);
    assert.equal((await call(`/service-orders/${standaloneRow.id}/resources`, 'PUT', { version: 1, reservations: [{ assetId, startDate: '2030-02-01', endDate: '2030-02-05' }] })).status, 204);
    const attachments: string[] = [];
    for (const signed of [false, true]) {
      const body = new FormData(); body.set('file', new Blob([Buffer.from([137,80,78,71,13,10,26,10,0])], { type: 'image/png' }), signed ? 'assinado.png' : 'anexo.png'); body.set('kind', 'contract'); body.set('signed', String(signed));
      const result = await fetch(base + `/financial/records/${record.id}/attachments`, { method: 'POST', headers: { origin: origin.origin, cookie, 'x-csrf-token': session.csrfToken }, body });
      assert.equal(result.status, 201); attachments.push((await result.json() as { id: string }).id);
    }
    for (const attachment of attachments) assert.equal((await call(`/financial/records/${record.id}/attachments/${attachment}`, 'DELETE')).status, 204);
    const links = await (await call(`/identity/teams/${team.id}/links`, 'GET')).json() as { id: string; reference: string; dueDate: string }[];
    assert.equal(links[0].id, record.id); assert.equal(links[0].reference, 'CT-TEST'); assert.ok(links[0].dueDate.startsWith('2030-02-10'));
    assert.equal((await call(`/identity/teams/${team.id}`, 'DELETE', {})).status, 409);
    assert.equal((await call(`/identity/teams/${team.id}`, 'DELETE', { linkedIds: [record.id] })).status, 204);
    assert.equal((await db.financialRecord.findUniqueOrThrow({ where: { id: record.id } })).teamId, null);
    assert.equal((await db.serviceOrder.findUniqueOrThrow({ where: { id: standaloneRow.id } })).teamId, null);
    const directory = await (await call('/identity/teams', 'GET')).json() as { teams: { id: string }[] }; assert.ok(!directory.teams.some(item => item.id === team.id));
    const form = new FormData(); form.set('file', new Blob([Buffer.from([137,80,78,71,13,10,26,10,0])], { type: 'image/png' }), 'wallpaper.png');
    assert.equal((await fetch(base + '/identity/preferences/wallpaper', { method: 'POST', headers: { origin: origin.origin, cookie, 'x-csrf-token': session.csrfToken }, body: form })).status, 201);
    const preference = await call('/identity/preferences', 'PATCH', { panel: '#345678', card: '#456789', wallpaper: 'custom' }); assert.equal(preference.status, 200);
    const pref = await preference.json() as { panel: string; card: string; wallpaperUrl: string }; assert.equal(pref.panel, '#345678'); assert.equal(pref.card, '#456789'); assert.equal(pref.wallpaperUrl, signedUrl);
  } finally {
    await app?.close();
    await db.financialAttachment.deleteMany({ where: { OR: [{ recordId: { in: records } }, { serviceOrderId: { in: orders } }] } });
    await db.serviceOrderEquipment.deleteMany({ where: { orderId: { in: orders } } }); await db.serviceOrderAssignee.deleteMany({ where: { orderId: { in: orders } } }); await db.serviceOrder.deleteMany({ where: { id: { in: orders } } });
    await db.equipmentReservation.deleteMany({ where: { recordId: { in: records } } }); await db.financialRecord.deleteMany({ where: { id: { in: records } } }); await db.teamMember.deleteMany({ where: { teamId: { in: teams } } }); await db.team.deleteMany({ where: { id: { in: teams } } });
    await db.inventoryAsset.deleteMany({ where: { id: assetId } }); await db.auditEvent.deleteMany({ where: { userId: { in: users } } }); await db.session.deleteMany({ where: { userId: { in: users } } }); await db.user.deleteMany({ where: { id: { in: users } } }); await prisma.onModuleDestroy();
  }
});

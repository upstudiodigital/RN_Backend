import 'reflect-metadata';
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';
import { ScryptPasswords } from '../src/modules/identity/infrastructure/scrypt-passwords';
import type { Opportunity, Activity } from '../src/modules/crm/domain/crm';
test('CRM PostgreSQL: autorização, funil, precisão, concorrência, atividades e histórico', async () => {
  const url = new URL(process.env.DATABASE_URL!);
  assert.ok(['localhost','127.0.0.1'].includes(url.hostname)); assert.ok(['/rn_admin_local','/rn_admin_test'].includes(url.pathname));
  const prisma = new PrismaService(); const db = prisma.getClient(); const run = randomUUID(); const actors = [randomUUID(), randomUUID()]; const ids: string[] = []; const partyId = randomUUID();
  const password = randomBytes(24).toString('hex'); const headers = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile(); const app = module.createNestApplication(); app.use(cookieParser()); app.setGlobalPrefix('api/v1');
  try {
    const hash = await new ScryptPasswords().hash(password);
    for (const [i, role] of (['COMMERCIAL','FINANCE'] as const).entries()) await db.user.create({ data: { id: actors[i], name: `CRM teste ${i}`, email: `crm-${i}-${run}@example.test`, role, passwordHash: hash } });
    await db.party.create({ data: { id: partyId, name: `Cliente CRM ${run}`, personType: 'COMPANY', customer: true, supplier: false } });
    await app.listen(0, '127.0.0.1'); const base = `${await app.getUrl()}/api/v1`;
    async function login(i: number) { const res = await fetch(`${base}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email: `crm-${i}-${run}@example.test`, password }) }); assert.equal(res.status, 204); const cookie = res.headers.get('set-cookie')!.split(';')[0]; const me = await (await fetch(`${base}/auth/me`, { headers: { cookie } })).json() as { csrfToken: string }; return { ...headers, cookie, 'x-csrf-token': me.csrfToken }; }
    const commercial = await login(0); const finance = await login(1);
    assert.equal((await fetch(`${base}/crm/opportunities`)).status, 401); assert.equal((await fetch(`${base}/crm/opportunities`, { headers: finance })).status, 403);
    async function request(path: string, method = 'GET', body?: unknown) { return fetch(`${base}/crm/${path}`, { method, headers: commercial, ...(body ? { body: JSON.stringify(body) } : {}) }); }
    const input = { title: `Teste CRM ${run}`, interest: 'PAVERS', source: 'SITE', ownerId: actors[0], contactName: 'Contato sintético', email: 'contato@example.test', estimatedAmount: '0.10' };
    const created = await request('opportunities', 'POST', input); assert.equal(created.status, 201); let opportunity = await created.json() as Opportunity; ids.push(opportunity.id); assert.equal(opportunity.estimatedAmount, '0.10');
    assert.equal((await request('opportunities', 'POST', { ...input, ownerId: actors[1] })).status, 400);
    const route = `opportunities/${opportunity.id}`;
    async function stage(next: string, expected = 200, reason = '') { const response = await request(`${route}/stage`, 'PATCH', { stage: next, version: opportunity.version, reason }); assert.equal(response.status, expected); if (expected === 200) opportunity = await response.json() as Opportunity; }
    await stage('WON', 400); await stage('QUALIFIED'); await stage('PROPOSAL'); await stage('NEGOTIATION'); await stage('WON', 400);
    const linked = await request(route, 'PUT', { ...input, partyId, version: opportunity.version }); assert.equal(linked.status, 200); opportunity = await linked.json() as Opportunity;
    await stage('WON'); await stage('NEGOTIATION', 400); await stage('NEGOTIATION', 200, 'Revisão solicitada'); await stage('LOST', 400); await stage('LOST', 200, 'Cliente adiou'); await stage('NEW', 200, 'Novo contato');
    const concurrent = await Promise.all(['A','B'].map((title) => request(route, 'PUT', { ...input, title, partyId, version: opportunity.version }))); assert.deepEqual(concurrent.map((r) => r.status).sort(), [200,409]);
    const activityInput = { title: 'Retornar contato', kind: 'CALL', ownerId: actors[0], dueDate: '2026-12-12', status: 'OPEN' };
    const activityRes = await request(`${route}/activities`, 'POST', activityInput); assert.equal(activityRes.status, 201); const activity = await activityRes.json() as Activity; assert.equal(activity.dueDate, '2026-12-12');
    const activityRoute = `${route}/activities/${activity.id}`;
    assert.equal((await request(activityRoute, 'PUT', { ...activityInput, version: activity.version, status: 'DONE' })).status, 200); assert.equal((await request(activityRoute, 'PUT', { ...activityInput, version: activity.version })).status, 409);
    const history = await (await request(`${route}/history`)).json() as { total: number }; assert.equal(history.total, 12);
    const summary = await (await request(`summary?search=${encodeURIComponent(run)}`)).json() as { stage: string; estimatedAmount: string }[];
    // Renamed by the concurrent edit: search by owner to include the saved opportunity.
    assert.equal(summary.length, 6);
    const exact = await (await request(`summary?ownerId=${actors[0]}`)).json() as { stage: string; estimatedAmount: string }[]; assert.equal(exact.find((s) => s.stage === 'NEW')?.estimatedAmount, '0.10');
  } finally {
    await app.close(); await db.opportunity.deleteMany({ where: { id: { in: ids } } }); await db.party.deleteMany({ where: { id: partyId } }); await db.auditEvent.deleteMany({ where: { userId: { in: actors } } }); await db.session.deleteMany({ where: { userId: { in: actors } } }); await db.user.deleteMany({ where: { id: { in: actors } } }); await prisma.onModuleDestroy();
  }
});

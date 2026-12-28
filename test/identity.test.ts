import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { IDENTITY_REPOSITORY, type IdentityRepository } from '../src/modules/identity/application/identity.repository';
import type { IdentitySession, IdentityUser } from '../src/modules/identity/domain/identity';
import { ScryptPasswords } from '../src/modules/identity/infrastructure/scrypt-passwords';
import { SafeExceptionFilter } from '../src/shared/infrastructure/safe-exception.filter';

const password = 'Senha-sintetica-para-testes-123!';
class MemoryIdentity implements IdentityRepository {
  user!: IdentityUser;
  sessions = new Map<string, IdentitySession>();
  actions: string[] = [];
  async findUser(email: string) { return email === this.user.email ? this.user : null; }
  async findSession(tokenHash: string) { return this.sessions.get(tokenHash) ?? null; }
  async createSession(userId: string, tokenHash: string, expiresAt: Date) {
    assert.equal(userId, this.user.id);
    this.sessions.set(tokenHash, { id: randomUUID(), user: this.user, expiresAt, revokedAt: null });
    this.actions.push('login');
  }
  async revokeSession(id: string) { for (const session of this.sessions.values()) if (session.id === id) session.revokedAt = new Date(); this.actions.push('logout'); }
  async recordFailure() { this.actions.push('failure'); }
}
async function fixture() {
  const repo = new MemoryIdentity();
  repo.user = { id: randomUUID(), name: 'Pessoa Teste', nickname: 'Pe', email: 'teste@example.test', role: 'ADMIN', active: true, mustChangePassword: false, passwordHash: await new ScryptPasswords().hash(password) };
  const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(IDENTITY_REPOSITORY).useValue(repo).compile();
  const app = module.createNestApplication();
  app.use(cookieParser()); app.useGlobalFilters(new SafeExceptionFilter()); app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const base = `${await app.getUrl()}/api/v1`;
  return { app, repo, base };
}
const headers = { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' };

test('sessão HTTP: acesso, CSRF, perfis, expiração, revogação e auditoria', async () => {
  const { app, repo, base } = await fixture();
  try {
    assert.equal((await fetch(`${base}/auth/me`)).status, 401);
    assert.equal((await fetch(`${base}/auth/login`, { method: 'POST', headers: { ...headers, origin: 'https://outro.example' }, body: JSON.stringify({ email: repo.user.email, password }) })).status, 403);
    const login = await fetch(`${base}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email: 'TESTE@example.test', password }) });
    assert.equal(login.status, 204);
    const setCookie = login.headers.get('set-cookie')!;
    assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Strict/); assert.match(setCookie, /Path=\/api\/v1/);
    assert.equal(login.headers.get('cache-control'), 'no-store');
    const cookie = setCookie.split(';')[0];
    assert.equal(repo.sessions.has(cookie.split('=')[1]), false, 'não persiste token em texto puro');
    const me = await fetch(`${base}/auth/me`, { headers: { cookie } });
    const data = await me.json() as { user: Record<string, unknown>; csrfToken: string };
    assert.equal(me.status, 200); assert.equal(data.user.role, 'ADMIN'); assert.equal(data.user.nickname, 'Pe');
    assert.equal('passwordHash' in data.user, false); assert.equal('token' in data, false);
    assert.equal((await fetch(`${base}/identity/roles`, { headers: { cookie } })).status, 200);
    repo.user.role = 'COMMERCIAL';
    assert.equal((await fetch(`${base}/identity/roles`, { headers: { cookie } })).status, 403);
    assert.equal((await fetch(`${base}/auth/logout`, { method: 'POST', headers: { ...headers, cookie } })).status, 403);
    assert.equal((await fetch(`${base}/auth/logout`, { method: 'POST', headers: { ...headers, cookie, 'x-csrf-token': 'é'.repeat(64) } })).status, 403);
    repo.user.active = false;
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie } })).status, 401);
    repo.user.active = true;
    const session = [...repo.sessions.values()][0];
    const previous = session.expiresAt;
    session.expiresAt = new Date(0);
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie } })).status, 401);
    session.expiresAt = previous;
    const logout = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { ...headers, cookie, 'x-csrf-token': data.csrfToken } });
    assert.equal(logout.status, 204);
    assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie } })).status, 401);
    assert.deepEqual(repo.actions, ['login', 'logout']);
  } finally { await app.close(); }
});

test('credenciais inválidas têm erro genérico; tentativas são limitadas', async () => {
  const { app, repo, base } = await fixture();
  try {
    for (const email of [repo.user.email, 'ausente@example.test']) {
      const response = await fetch(`${base}/auth/login`, { method: 'POST', headers, body: JSON.stringify({ email, password: 'incorreta' }) });
      assert.equal(response.status, 401);
      assert.match(await response.text(), /E-mail ou senha inválidos/);
    }
    for (let i = 0; i < 3; i++) assert.equal((await fetch(`${base}/auth/login`, { method: 'POST', headers, body: '{}' })).status, 400);
    assert.equal((await fetch(`${base}/auth/login`, { method: 'POST', headers, body: '{}' })).status, 429);
    assert.equal(repo.sessions.size, 0);
    assert.deepEqual(repo.actions, ['failure', 'failure']);
  } finally { await app.close(); }
});

test('hash de senha usa sal e valida a senha sem truncá-la', async () => {
  const hasher = new ScryptPasswords();
  const first = await hasher.hash(password);
  const second = await hasher.hash(password);
  assert.notEqual(first, second);
  assert.equal(await hasher.verify(password, first), true);
  assert.equal(await hasher.verify(`${password}x`, first), false);
  assert.equal(await hasher.verify(password, 'inválido'), false);
});

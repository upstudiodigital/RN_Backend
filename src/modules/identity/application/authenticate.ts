import { createHash, randomBytes } from 'node:crypto';
import { InvalidCredentials, InvalidSession, type SessionUser } from '../domain/identity';
import { permissionsFor } from '../domain/permissions';
import type { IdentityRepository, PasswordHasher } from './identity.repository';

// Tokens são aleatórios; somente hashes são persistidos. A senha nunca sai deste caso de uso.
export const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');
export const csrfFor = (raw: string) => createHash('sha256').update(`rn-csrf:${raw}`).digest('hex');
export class Authenticate {
  private readonly dummyHash: Promise<string>;
  constructor(private readonly repository: IdentityRepository, private readonly passwords: PasswordHasher) {
    this.dummyHash = passwords.hash(randomBytes(32).toString('hex'));
  }
  async login(email: string, password: string) {
    const user = await this.repository.findUser(email.trim().toLowerCase());
    const valid = await this.passwords.verify(password, user?.passwordHash ?? await this.dummyHash);
    if (!user?.active || !valid) {
      await this.repository.recordFailure();
      throw new InvalidCredentials();
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    await this.repository.createSession(user.id, hashToken(token), expiresAt, user.passwordHash);
    return { token, expiresAt };
  }
  async session(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new InvalidSession();
    const session = await this.repository.findSession(hashToken(token));
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() || !session.user.active) throw new InvalidSession();
    const { id, name, email, role } = session.user;
    const user: SessionUser = { id, name, nickname: session.user.nickname ?? null, email, role, permissions: permissionsFor(role), mustChangePassword: session.user.mustChangePassword ?? false };
    return { sessionId: session.id, user, csrfToken: csrfFor(token), expiresAt: session.expiresAt };
  }
  async logout(sessionId: string, userId: string) { await this.repository.revokeSession(sessionId, userId); }
}

import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import type { IdentityRepository } from '../application/identity.repository';
import { InvalidCredentials } from '../domain/identity';

@Injectable()
export class PrismaIdentityRepository implements IdentityRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  findUser(email: string) { return this.prisma.getClient().user.findUnique({ where: { email } }); }
  findSession(tokenHash: string) { return this.prisma.getClient().session.findUnique({ where: { tokenHash }, include: { user: true } }); }
  async createSession(userId: string, tokenHash: string, expiresAt: Date, expectedPasswordHash: string) {
    const db = this.prisma.getClient();
    await db.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const user = await transaction.user.findUnique({ where: { id: userId } });
      if (!user?.active || user.passwordHash !== expectedPasswordHash) throw new InvalidCredentials();
      await transaction.session.create({ data: { userId, tokenHash, expiresAt } });
      await transaction.auditEvent.create({ data: { userId, action: 'identity.login.succeeded' } });
    });
  }
  async revokeSession(id: string, userId: string) {
    const db = this.prisma.getClient();
    await db.$transaction([
      db.session.update({ where: { id, userId }, data: { revokedAt: new Date() } }),
      db.auditEvent.create({ data: { userId, action: 'identity.logout' } }),
    ]);
  }
  async recordFailure() { await this.prisma.getClient().auditEvent.create({ data: { action: 'identity.login.failed' } }); }
}

import { createTransport, type Transporter } from 'nodemailer';
import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import { PASSWORD_HASHER, type PasswordHasher } from '../application/identity.repository';

const expiryMinutes = 10;
const maxAttempts = 5;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const resendDelay = 120_000;
function diagnosticCode(error: unknown) {
  if (!error || typeof error !== 'object') return 'sem código';
  const code = 'code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,25}$/.test(error.code) ? error.code : 'sem código';
  const status = 'responseCode' in error && typeof error.responseCode === 'number' ? ` / SMTP ${error.responseCode}` : '';
  return code + status;
}

const digest = (email: string, code: string, secret: string) => createHmac('sha256', secret).update(email + ':' + code).digest('hex');

@Injectable()
export class PasswordRecovery {
  private readonly logger = new Logger(PasswordRecovery.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PASSWORD_HASHER) private readonly passwords: PasswordHasher,
  ) {}

  request(email: string) {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT ?? '587');
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASSWORD;
    const from = process.env.PASSWORD_RECOVERY_FROM?.trim() || user;
    const secret = process.env.PASSWORD_RECOVERY_SECRET;
    if (!host || !user || !pass || !from || !secret || secret.length < 32 || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ServiceUnavailableException('A recuperação por e-mail está indisponível. Fale com a administração da RN.');
    }

    const transport = createTransport({
      host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    });
    void this.issue(email, transport, from, secret).catch((error: unknown) => this.logger.warn(`Falha ao preparar a recuperação de senha (${diagnosticCode(error)}).`));
  }

  private async issue(email: string, transport: Transporter, from: string, secret: string) {
    const db = this.prisma.getClient();
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
    const tokenHash = digest(email, code, secret);
    const now = new Date();
    const user = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const current = await tx.user.findUnique({ where: { email }, select: { id: true, active: true, version: true, passwordRecovery: true } });
      if (!current?.active || (current.passwordRecovery && now.getTime() - current.passwordRecovery.requestedAt.getTime() < resendDelay)) return null;
      const data = { tokenHash, attempts: 0, userVersion: current.version, requestedAt: now, expiresAt: new Date(now.getTime() + expiryMinutes * 60_000) };
      await tx.passwordRecovery.upsert({ where: { userId: current.id }, update: data, create: { userId: current.id, ...data } });
      return current;
    });
    if (!user) return;

    try {
      const result = await transport.sendMail({
        from, to: email, subject: 'Redefina sua senha da RN',
        text: `Seu código de recuperação da RN é: ${code}\n\nDigite o código na tela de login em até ${expiryMinutes} minutos. Se você não fez a solicitação, ignore este e-mail.`,
      });
      if (!result.accepted?.length) throw new Error('Entrega recusada');
    } catch (error) {
      this.logger.warn(`Falha no envio do código de recuperação (${diagnosticCode(error)}).`);
      await db.passwordRecovery.deleteMany({ where: { userId: user.id, tokenHash } });
    }
  }

  async reset(email: string, code: string, password: string) {
    const db = this.prisma.getClient();
    const secret = process.env.PASSWORD_RECOVERY_SECRET;
    if (!secret || secret.length < 32) throw new ServiceUnavailableException('A recuperação por e-mail está indisponível.');
    const expected = Buffer.from(digest(email, code, secret), 'hex');
    const changed = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      const now = new Date();
      const user = await tx.user.findUnique({ where: { email }, select: { id: true, active: true, version: true, passwordRecovery: true } });
      const recovery = user?.passwordRecovery;
      if (!user?.active || !recovery || recovery.userVersion !== user.version || recovery.expiresAt <= now || recovery.attempts >= maxAttempts) return false;
      if (!timingSafeEqual(expected, Buffer.from(recovery.tokenHash, 'hex'))) {
        await tx.passwordRecovery.update({ where: { userId: user.id }, data: { attempts: { increment: 1 } } });
        return false;
      }
      const passwordHash = await this.passwords.hash(password);
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, version: { increment: 1 } },
      });
      await tx.passwordRecovery.delete({ where: { userId: user.id } });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
      await tx.auditEvent.create({ data: { userId: user.id, targetUserId: user.id, action: 'identity.password.changed' } });
      return true;
    });
    if (!changed) throw new BadRequestException('Código inválido ou expirado. Confira o código ou solicite outro.');
  }
}

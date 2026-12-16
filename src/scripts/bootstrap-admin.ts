import 'dotenv/config';
import { PrismaService } from '../shared/infrastructure/prisma.service';
import { ScryptPasswords } from '../modules/identity/infrastructure/scrypt-passwords';
import { initialPasswordMinLength } from '../modules/identity/domain/bootstrap-policy';

async function bootstrapAdmin() {
  const email = process.env.RN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const name = process.env.RN_BOOTSTRAP_NAME?.trim();
  const password = process.env.RN_BOOTSTRAP_PASSWORD;
  const minimum = initialPasswordMinLength({ nodeEnv: process.env.NODE_ENV, allowShort: process.env.RN_ALLOW_SHORT_LOCAL_BOOTSTRAP, databaseURL: process.env.DATABASE_URL });
  delete process.env.RN_BOOTSTRAP_PASSWORD;
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || name.length > 160 || !password || password.length < minimum || password.length > 128) throw new Error('Dados inválidos');
  const passwordHash = await new ScryptPasswords().hash(password);
  const prisma = new PrismaService();
  try {
    await prisma.getClient().$transaction(async (db) => {
      // Serializa duas execuções concorrentes do bootstrap sem depender de cadastro público.
      await db.$queryRaw`SELECT pg_advisory_xact_lock(726001)::text`;
      if (await db.user.count() !== 0) throw new Error('Bootstrap já executado');
      const user = await db.user.create({ data: { email, name, passwordHash, role: 'ADMIN', mustChangePassword: true } });
      await db.auditEvent.create({ data: { userId: user.id, action: 'identity.admin.bootstrapped' } });
    });
    console.log('Administrador inicial criado. Nenhuma credencial foi exibida.');
  } finally { await prisma.onModuleDestroy(); }
}

void bootstrapAdmin().catch(() => {
  console.error('Bootstrap não concluído. Confira o banco, os campos RN_BOOTSTRAP_EMAIL/NAME/PASSWORD (senha de 16 a 128 caracteres) e se já existem usuários.');
  process.exitCode = 1;
});

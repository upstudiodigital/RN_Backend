import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import type { SalesDirectory } from '../identity.contract';
@Injectable()
export class PrismaSalesDirectory implements SalesDirectory {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  find(id: string) { return this.prisma.getClient().user.findFirst({ where: { id, active: true, mustChangePassword: false, role: { in: ['ADMIN', 'COMMERCIAL'] } }, select: { id: true, name: true } }); }
  list() { return this.prisma.getClient().user.findMany({ where: { active: true, mustChangePassword: false, role: { in: ['ADMIN', 'COMMERCIAL'] } }, select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] }); }
}

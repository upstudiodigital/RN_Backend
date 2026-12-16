import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import type { CustomerDirectory } from '../parties.contract';
@Injectable()
export class PrismaCustomerDirectory implements CustomerDirectory {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  find(id: string) { return this.prisma.getClient().party.findUnique({ where: { id }, select: { id: true, name: true, active: true, customer: true, document: true, email: true, phone: true, street: true, number: true, city: true, state: true } }); }
  search(search: string) { return this.prisma.getClient().party.findMany({ where: { active: true, customer: true, name: { contains: search, mode: 'insensitive' } }, select: { id: true, name: true }, take: 30, orderBy: [{ name: 'asc' }, { id: 'asc' }] }); }
}

import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import type { PartiesRepository } from '../application/parties.repository';
import { PartyError, type Actor, type PartyInput, type PartySearch } from '../domain/party';
import { PARTY_FIELDS } from '../domain/normalize-party';
function mapped(error: unknown): never {
  if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') throw new PartyError('DUPLICATE', 'Este CPF/CNPJ já está cadastrado. Localize o cadastro existente, inclusive entre os inativos.', 'document');
  throw error;
}
@Injectable()
export class PrismaPartiesRepository implements PartiesRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async list(query: PartySearch) {
    const compact = query.search.toUpperCase().replace(/[.\-/\s]/g, '');
    const or: Prisma.PartyWhereInput[] = [{ name: { contains: query.search, mode: 'insensitive' } }, { tradeName: { contains: query.search, mode: 'insensitive' } }, { email: { contains: query.search, mode: 'insensitive' } }, { city: { contains: query.search, mode: 'insensitive' } }];
    if (compact && /^[A-Z0-9]+$/.test(compact)) or.push({ document: { contains: compact } });
    const where: Prisma.PartyWhereInput = { archivedAt: null, ...(query.search ? { OR: or } : {}), ...(query.kind === 'customer' ? { customer: true } : query.kind === 'supplier' ? { supplier: true } : {}), ...(query.active === undefined ? {} : { active: query.active }) };
    const db = this.prisma.getClient();
    const [items, total] = await db.$transaction([db.party.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), db.party.count({ where })]);
    return { items, total };
  }
  find(id: string) { return this.prisma.getClient().party.findUnique({ where: { id } }); }
  async create(input: PartyInput, actor: Actor) {
    try { return await this.prisma.getClient().$transaction(async (db) => {
      const party = await db.party.create({ data: input });
      await db.partyEvent.create({ data: { partyId: party.id, actorId: actor.id, actorName: actor.name, action: 'created', version: 0, fields: [...PARTY_FIELDS] } });
      return party;
    }); } catch (error) { mapped(error); }
  }
  async update(id: string, version: number, input: PartyInput, actor: Actor) {
    try { return await this.prisma.getClient().$transaction(async (db) => {
      const current = await db.party.findUnique({ where: { id } });
      if (!current) throw new PartyError('NOT_FOUND', 'Cadastro não encontrado');
      if (current.version !== version) throw new PartyError('STALE', 'Este cadastro mudou. Atualize a lista antes de salvar novamente.');
      const fields = PARTY_FIELDS.filter((field) => current[field] !== input[field]);
      if (!fields.length) return current;
      const updated = await db.party.updateMany({ where: { id, version, archivedAt: null }, data: { ...input, version: { increment: 1 } } });
      if (updated.count !== 1) throw new PartyError('STALE', 'Este cadastro mudou. Atualize a lista antes de salvar novamente.');
      await db.partyEvent.create({ data: { partyId: id, actorId: actor.id, actorName: actor.name, action: 'updated', version: version + 1, fields } });
      return db.party.findUniqueOrThrow({ where: { id } });
    }); } catch (error) { mapped(error); }
  }
  async history(partyId: string, page: number) {
    const db = this.prisma.getClient();
    const [items, total] = await db.$transaction([db.partyEvent.findMany({ where: { partyId }, select: { id: true, actorName: true, action: true, version: true, fields: true, createdAt: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 10, skip: (page - 1) * 10 }), db.partyEvent.count({ where: { partyId } })]);
    return { items, total };
  }
}

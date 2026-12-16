import { BadRequestException } from '@nestjs/common';
import type { PartySearch } from '../domain/party';
export function partyId(id: string) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) throw new BadRequestException('Identificador inválido');
  return id;
}
export function pageNumber(value: unknown, fallback = 1, max = 10000): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d{0,4}$/.test(value) || Number(value) > max) throw new BadRequestException('Paginação inválida');
  return Number(value);
}
export function partyQuery(query: Record<string, unknown>): PartySearch {
  if (Object.keys(query).some((key) => !['page', 'pageSize', 'search', 'kind', 'active'].includes(key))) throw new BadRequestException('Filtro não reconhecido');
  if (query.kind !== undefined && !['customer', 'supplier'].includes(query.kind as string)) throw new BadRequestException('Tipo de relacionamento inválido');
  if (query.active !== undefined && !['true', 'false'].includes(query.active as string)) throw new BadRequestException('Status inválido');
  if (query.search !== undefined && (typeof query.search !== 'string' || query.search.length > 160)) throw new BadRequestException('Busca inválida');
  return { page: pageNumber(query.page), pageSize: pageNumber(query.pageSize, 10, 50), search: (query.search as string | undefined)?.trim() ?? '', ...(query.kind === undefined ? {} : { kind: query.kind as 'customer' | 'supplier' }), ...(query.active === undefined ? {} : { active: query.active === 'true' }) };
}

import { BadRequestException } from '@nestjs/common';
import { ROLES, type Role } from '../domain/permissions';
export function objectBody(body: unknown, keys: string[]): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !keys.includes(key))) throw new BadRequestException('Campos inválidos');
  return body as Record<string, unknown>;
}
export function text(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new BadRequestException('Texto inválido');
  return value.trim();
}
export function email(value: unknown) {
  const result = text(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new BadRequestException('E-mail inválido');
  return result;
}
export function role(value: unknown): Role {
  if (typeof value !== 'string' || !ROLES.includes(value as Role)) throw new BadRequestException('Perfil inválido');
  return value as Role;
}
export function password(value: unknown) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128 || !value.trim()) throw new BadRequestException('A senha precisa ter de 12 a 128 caracteres');
  return value;
}
export function version(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new BadRequestException('Versão inválida');
  return value;
}
export function uuid(value: string): string {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) throw new BadRequestException('Identificador inválido');
  return value;
}
export function pagination(query: Record<string, unknown>) {
  const parse = (value: unknown, fallback: number, max: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d{0,4}$/.test(value) || Number(value) > max) throw new BadRequestException('Paginação inválida');
    return Number(value);
  };
  return { page: parse(query.page, 1, 10000), pageSize: parse(query.pageSize, 10, 50) };
}

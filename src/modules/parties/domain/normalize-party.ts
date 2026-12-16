import { PartyError, type PartyInput } from './party';
import { validDocument } from './document';
export const PARTY_FIELDS = ['name', 'tradeName', 'personType', 'document', 'customer', 'supplier', 'active', 'contactName', 'email', 'phone', 'postalCode', 'street', 'number', 'complement', 'district', 'city', 'state'] as const;
export const STATES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
export function normalizeParty(body: unknown): PartyInput {
  const fail = (message: string, field?: string): never => { throw new PartyError('INVALID', message, field); };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Cadastro inválido');
  const data = body as Record<string, unknown>;
  if (Object.keys(data).some((key) => ![...PARTY_FIELDS, 'version'].includes(key as typeof PARTY_FIELDS[number]))) return fail('Campos não reconhecidos');
  const text = (field: string, max: number): string | null => {
    const value = data[field];
    if (value === null || value === undefined || value === '') return null;
    const labels: Record<string, string> = { name: 'nome / razão social', tradeName: 'nome fantasia', document: 'CPF / CNPJ', contactName: 'pessoa de contato', email: 'e-mail', phone: 'telefone', postalCode: 'CEP', street: 'logradouro', number: 'número', complement: 'complemento', district: 'bairro', city: 'cidade', state: 'UF' };
    if (typeof value !== 'string' || value.trim().length > max || [...value].some((character) => character.charCodeAt(0) < 32)) return fail(`Preencha ${labels[field] ?? field} com um texto válido`, field);
    return value.trim() || null;
  };
  const name = text('name', 160);
  if (!name) return fail('Informe o nome ou razão social', 'name');
  if (data.personType !== 'INDIVIDUAL' && data.personType !== 'COMPANY') return fail('Escolha pessoa física ou jurídica', 'personType');
  for (const field of ['customer', 'supplier', 'active']) if (typeof data[field] !== 'boolean') return fail('Tipo de relacionamento ou status inválido', field);
  if (!data.customer && !data.supplier) return fail('Marque cliente, fornecedor ou ambos', 'customer');
  let document = text('document', 24)?.toUpperCase().replace(/[.\-/\s]/g, '') ?? null;
  if (document === '') document = null;
  if (document && !validDocument(document, data.personType)) return fail(data.personType === 'INDIVIDUAL' ? 'CPF inválido. Confira os dígitos.' : 'CNPJ inválido. Confira os caracteres e dígitos.', 'document');
  const email = text('email', 254)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('E-mail inválido', 'email');
  const phoneText = text('phone', 30);
  if (phoneText && !/^[+\d()\s-]+$/.test(phoneText)) return fail('Telefone inválido', 'phone');
  const phone = phoneText?.replace(/\D/g, '') || null;
  if (phone && !/^\d{10,15}$/.test(phone)) return fail('Informe um telefone com DDD, de 10 a 15 dígitos', 'phone');
  const postalText = text('postalCode', 10);
  if (postalText && !/^[\d\s-]+$/.test(postalText)) return fail('CEP inválido', 'postalCode');
  const postalCode = postalText?.replace(/\D/g, '') || null;
  if (postalCode && postalCode.length !== 8) return fail('O CEP deve ter 8 dígitos', 'postalCode');
  const state = text('state', 2)?.toUpperCase() ?? null;
  if (state && !STATES.includes(state)) return fail('UF inválida', 'state');
  return { name, tradeName: text('tradeName', 160), personType: data.personType, document, customer: data.customer as boolean, supplier: data.supplier as boolean, active: data.active as boolean,
    contactName: text('contactName', 160), email, phone, postalCode, street: text('street', 160), number: text('number', 30), complement: text('complement', 100), district: text('district', 100), city: text('city', 100), state };
}

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { AccountsController } from '../src/modules/identity/presentation/accounts.controller';
import type { ManageAccounts } from '../src/modules/identity/application/manage-accounts';
import type { SessionRequest } from '../src/modules/identity/presentation/session-request';
import { CloudinaryDocuments } from '../src/shared/infrastructure/cloudinary-documents';

test('telefone: normaliza número, preserva DDI e rejeita entrada inválida', async () => {
  let saved: Record<string, unknown> = {};
  const service = { create: async (_actor: string, input: Record<string, unknown>) => {
    saved = input; return { ...input, id: 'test', photoUrl: null };
  } } as unknown as ManageAccounts;
  const controller = new AccountsController(service, new CloudinaryDocuments());
  const request = { identity: { user: { id: 'actor' } } } as unknown as SessionRequest;
  const base = { name: 'Teste', role: 'EMPLOYEE', phoneCountry: '55' };
  const result = await controller.create({ ...base, phone: '(48) 99999-1234' }, request);
  assert.equal(saved.phone, '48999991234');
  assert.equal(saved.phoneCountry, '55');
  assert.equal(result.phone, '48999991234');
  await controller.create({ ...base, phone: '' }, request);
  assert.equal(saved.phone, null);
  await assert.rejects(controller.create({ ...base, phone: 'abc' }, request), /Telefone inválido/);
  await assert.rejects(controller.create({ ...base, phone: '123456789012345' }, request), /Telefone inválido/);
  await assert.rejects(controller.create({ ...base, phoneCountry: 'x', phone: '48999991234' }, request), /DDI inválido/);
});

test('avatar: leitura retorna URL de entrega assinada sem expor segredo', async (t) => {
  const keys = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const;
  const previous = keys.map(key => process.env[key]);
  Object.assign(process.env, { CLOUDINARY_CLOUD_NAME: 'test-cloud', CLOUDINARY_API_KEY: 'test-key', CLOUDINARY_API_SECRET: 'test-secret' });
  t.after(() => keys.forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; }));
  const cloud = new CloudinaryDocuments();
  const url = 'https://res.cloudinary.com/test-cloud/raw/authenticated/v123/users/photo.jpg';
  const signed = cloud.deliveryUrl(url)!;
  const delivery = new URL(signed);
  assert.equal(delivery.origin, 'https://api.cloudinary.com');
  assert.equal(delivery.pathname, '/v1_1/test-cloud/raw/download');
  assert.equal(delivery.searchParams.get('public_id'), 'users/photo.jpg');
  assert.match(delivery.searchParams.get('signature')!, /^[a-f0-9]{64}$/);
  assert.ok(Number(delivery.searchParams.get('expires_at')) > Date.now() / 1000);
  assert.ok(!signed.includes('test-secret'));
  const providerSigned = 'https://res.cloudinary.com/test-cloud/raw/authenticated/s--abcdefgh--/v123/users/photo.jpg';
  assert.equal(cloud.deliveryUrl(providerSigned), providerSigned);
  assert.equal(cloud.deliveryUrl('https://example.com/photo.jpg'), null);
  assert.equal(cloud.deliveryUrl(null), null);
  const service = { list: async () => ({ items: [{ id: 'test', photoId: 'asset', photoUrl: url }], total: 1 }) } as unknown as ManageAccounts;
  const result = await new AccountsController(service, cloud).list({});
  assert.equal(result.items[0].photoUrl, signed);
  assert.equal(result.items[0].hasPhoto, true);
  assert.ok(!('photoId' in result.items[0]));
});

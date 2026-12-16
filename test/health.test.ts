import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { HEALTH_PROBE } from '../src/modules/health/application/health.port';

test('health HTTP separa processo de banco e não vaza erros', async () => {
  let ready = false;
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(HEALTH_PROBE).useValue({ isReady: async () => { if (!ready) throw new Error('senha secreta'); return true; } }).compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  try {
    const base = await app.getUrl();
    assert.equal((await fetch(`${base}/api/v1/health/live`)).status, 200);
    const failure = await fetch(`${base}/api/v1/health/ready`);
    assert.equal(failure.status, 503);
    assert.equal((await failure.text()).includes('secreta'), false);
    ready = true;
    assert.equal((await fetch(`${base}/api/v1/health/ready`)).status, 200);
    assert.equal((await fetch(`${base}/api/v1/customers`)).status, 404);
  } finally { await app.close(); }
});

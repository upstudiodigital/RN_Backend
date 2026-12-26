import 'reflect-metadata';
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {Test} from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import {AppModule} from '../src/app.module';
import {PrismaService} from '../src/shared/infrastructure/prisma.service';
import {ScryptPasswords} from '../src/modules/identity/infrastructure/scrypt-passwords';
import type {Asset} from '../src/modules/inventory/domain/inventory';
import type {Quotation} from '../src/modules/quotations/application/quotation.repository';
test('inventário HTTP/PostgreSQL: permissões, horas cobradas e snapshot imutável',async()=>{
 const url=new URL(process.env.DATABASE_URL!);assert.ok(['localhost','127.0.0.1'].includes(url.hostname));assert.ok(['/rn_admin_local','/rn_admin_test'].includes(url.pathname));
 const prisma=new PrismaService();const db=prisma.getClient();const run=randomUUID();const ids=[randomUUID(),randomUUID(),randomUUID()];const password=randomBytes(24).toString('hex');const assets:string[]=[];const quotes:string[]=[];let itemId:string|null=null;
 const module=await Test.createTestingModule({imports:[AppModule]}).compile();const app=module.createNestApplication();app.use(cookieParser());app.setGlobalPrefix('api/v1');
 try {
  const hash=await new ScryptPasswords().hash(password);for(const [i,role]of(['ADMIN','COMMERCIAL','EMPLOYEE']as const).entries())await db.user.create({data:{id:ids[i],email:`inventory-${i}-${run}@example.test`,name:'Inventário sintético',role,passwordHash:hash}});
  await app.listen(0,'127.0.0.1');const base=(await app.getUrl())+'/api/v1';const origin={origin:'http://127.0.0.1:5173','content-type':'application/json'};
  async function login(i:number){const r=await fetch(base+'/auth/login',{method:'POST',headers:origin,body:JSON.stringify({email:`inventory-${i}-${run}@example.test`,password})});assert.equal(r.status,204);const cookie=r.headers.get('set-cookie')!.split(';')[0];const me=await(await fetch(base+'/auth/me',{headers:{cookie}})).json()as{csrfToken:string};return {...origin,cookie,'x-csrf-token':me.csrfToken};}
  const admin=await login(0);const sales=await login(1);const employee=await login(2);
  const request=(path:string,method='GET',body?:unknown,headers=admin)=>fetch(base+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await fetch(base+'/inventory')).status,401);assert.equal((await request('/inventory','GET',undefined,employee)).status,403);
  const body={name:'Trator de teste '+run,identifier:'TR-TEST',kind:'machine',fuelType:'diesel',hoursPerLiter:'0.5',metersPerLiter:'100',hourlyRate:'150',available:true};
  assert.equal((await request('/inventory','POST',body,sales)).status,403);
  assert.equal((await request('/inventory','POST',{...body,hoursPerLiter:'0'})).status,400);
  let response=await request('/inventory','POST',body);assert.equal(response.status,201);let asset=await response.json()as Asset;assets.push(asset.id);
  assert.equal(asset.hoursPerLiter,'0.500');assert.equal((await request('/inventory/options','GET',undefined,sales)).status,200);
  response=await request('/quotations/catalog','POST',{name:'Serviço de teste '+run,kind:'SERVICE',unit:'M2',price:'48',cost:'31',active:true});assert.equal(response.status,201);itemId=(await response.json()as{id:string}).id;
  const quoteBody={title:'Serviço com máquina',partyId:null,validUntil:'2099-12-31',terms:'',items:[{catalogId:itemId,description:'Assentamento',unit:'M2',quantity:'2',unitPrice:'48',unitCost:'31',dimensions:{length:'1',width:'2'}}],resourceUsage:[{assetId:asset.id,hours:'1.5'}]};
  response=await request('/quotations','POST',quoteBody,sales);assert.equal(response.status,201);const quote=await response.json()as Quotation;quotes.push(quote.id);assert.equal(quote.revisions[0].payload.resourceTotal,'225.00');assert.equal(quote.revisions[0].payload.total,'321.00');assert.equal(quote.revisions[0].payload.resourceEstimates?.[0].fuelLiters,'3.000');
  response=await request('/inventory/'+asset.id,'PUT',{...body,version:asset.version,hourlyRate:'200'});assert.equal(response.status,200);asset=await response.json()as Asset;
  assert.equal((await request('/inventory/'+asset.id,'PUT',{...body,version:0})).status,409);
  response=await request('/quotations/'+quote.id);const saved=await response.json()as Quotation;assert.equal(saved.revisions[0].payload.resourceEstimates?.[0].hourlyRate,'150.00');
  response=await request('/inventory/'+asset.id,'PUT',{...body,version:asset.version,available:false});assert.equal(response.status,200);
  assert.equal((await request('/quotations','POST',quoteBody,sales)).status,400);
  response=await request('/quotations/'+quote.id+'/revisions/1/pdf','GET',undefined,sales);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/pdf');
  const history=await(await request('/inventory/'+asset.id+'/history')).json()as unknown[];assert.equal(history.length,3);
 } finally {
  await app.close();await db.quoteEvent.deleteMany({where:{quotationId:{in:quotes}}});await db.quoteRevision.deleteMany({where:{quotationId:{in:quotes}}});await db.quotation.deleteMany({where:{id:{in:quotes}}});
  await db.inventoryAssetEvent.deleteMany({where:{assetId:{in:assets}}});await db.inventoryAsset.deleteMany({where:{id:{in:assets}}});
  if(itemId){await db.commercialItemEvent.deleteMany({where:{itemId}});await db.commercialItem.delete({where:{id:itemId}});}
  await db.auditEvent.deleteMany({where:{userId:{in:ids}}});await db.session.deleteMany({where:{userId:{in:ids}}});await db.user.deleteMany({where:{id:{in:ids}}});await prisma.onModuleDestroy();
 }
});

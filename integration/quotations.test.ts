import 'reflect-metadata';
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/infrastructure/prisma.service';
import { ScryptPasswords } from '../src/modules/identity/infrastructure/scrypt-passwords';
import type { CatalogItem, Quotation } from '../src/modules/quotations/application/quotation.repository';
import { proposalPdf } from '../src/modules/quotations/infrastructure/proposal-pdf';
test('orçamentos PostgreSQL: catálogo, revisão imutável, aprovação, PDF privado e aceite',async()=>{
  const url=new URL(process.env.DATABASE_URL!);assert.ok(['localhost','127.0.0.1'].includes(url.hostname));assert.ok(['/rn_admin_local','/rn_admin_test'].includes(url.pathname));
  const prisma=new PrismaService();const db=prisma.getClient();const run=randomUUID();const actors=[randomUUID(),randomUUID(),randomUUID()];const partyId=randomUUID();const opportunityId=randomUUID();const financialIds:string[]=[];const quoteIds:string[]=[];const teamIds:string[]=[];const itemIds:string[]=[];const password=randomBytes(24).toString('hex');const origin={origin:'http://127.0.0.1:5173','content-type':'application/json'};
  const module=await Test.createTestingModule({imports:[AppModule]}).compile();const app=module.createNestApplication();app.use(cookieParser());app.setGlobalPrefix('api/v1');
  try{
    const hash=await new ScryptPasswords().hash(password);for(const [i,role]of(['ADMIN','COMMERCIAL','FINANCE']as const).entries())await db.user.create({data:{id:actors[i],email:`quotes-${i}-${run}@example.test`,name:`Orçamento sintético ${i}`,role,employee:i===1,passwordHash:hash}});
    await db.party.create({data:{id:partyId,name:'Cliente sintético de proposta',personType:'COMPANY',customer:true,supplier:false}});
    await db.opportunity.create({data:{id:opportunityId,title:'Oportunidade sintética',interest:'PAVERS',source:'SITE',partyId,customerName:'Cliente sintético de proposta',ownerId:actors[1],ownerName:'Comercial sintético'}});
    await app.listen(0,'127.0.0.1');const base=`${await app.getUrl()}/api/v1`;
    async function login(i:number){const r=await fetch(`${base}/auth/login`,{method:'POST',headers:origin,body:JSON.stringify({email:`quotes-${i}-${run}@example.test`,password})});assert.equal(r.status,204);const cookie=r.headers.get('set-cookie')!.split(';')[0];const me=await(await fetch(`${base}/auth/me`,{headers:{cookie}})).json()as{csrfToken:string};return{...origin,cookie,'x-csrf-token':me.csrfToken};}
    const admin=await login(0);const commercial=await login(1);const finance=await login(2);
    async function request(path:string,method='GET',body?:unknown,headers=commercial){return fetch(`${base}/quotations${path}`,{method,headers,...(body?{body:JSON.stringify(body)}:{})});}
    assert.equal((await fetch(`${base}/quotations`)).status,401);assert.equal((await request('','GET',undefined,finance)).status,403);
    const accountUpdate = await fetch(`${base}/identity/users/${actors[1]}`, {
      method: 'PATCH', headers: admin,
      body: JSON.stringify({ name: 'Funcionário de teste', email: `quotes-1-${run}@example.test`, role: 'COMMERCIAL', active: true, version: 0, userType: 'employee' }),
    });
    assert.equal(accountUpdate.status, 200);
    assert.equal((await accountUpdate.json() as { userType: string }).userType, 'employee');
    const teamInput = { name: `Equipe sintética ${run}`, active: true, memberIds: [actors[1]] };
    const createTeam = (headers: typeof admin, body: unknown) => fetch(`${base}/identity/teams`, { method: 'POST', headers, body: JSON.stringify(body) });
    assert.equal((await createTeam(commercial, teamInput)).status, 403);
    assert.equal((await createTeam(admin, { ...teamInput, memberIds: [actors[2]] })).status, 400);
    const teamResponse = await createTeam(admin, teamInput);
    assert.equal(teamResponse.status, 201);
    const team = await teamResponse.json() as { id: string; name: string };
    teamIds.push(team.id);
    const updateTeam = await fetch(`${base}/identity/teams/${team.id}`, { method: 'PUT', headers: admin, body: JSON.stringify(teamInput) });
    assert.equal(updateTeam.status, 200);
    const directory = await (await fetch(`${base}/planning/assignment-options`, { headers: commercial })).json() as { people: { id: string }[]; teams: { id: string }[] };
    assert.ok(directory.people.some(({ id }) => id === actors[1]));
    assert.ok(directory.teams.some(({ id }) => id === team.id));
    assert.equal((await fetch(`${base}/planning/assignment-options`, { headers: finance })).status, 403);
    const catalogBody={name:'Paver sintético',kind:'PRODUCT',unit:'M2',price:'0.12',cost:'0.04',active:true};
    assert.equal((await request('/catalog','POST',catalogBody,{...origin,cookie:commercial.cookie} as typeof commercial)).status,403);
    const catalogResponse=await request('/catalog','POST',catalogBody);assert.equal(catalogResponse.status,201);let item=await catalogResponse.json()as CatalogItem;itemIds.push(item.id);
    const input={planning:{deliveryDate:'2099-08-01',startDate:null,endDate:null,assignmentType:'TEAM',assigneeIds:[team.id]},title:`Proposta ${run}`,partyId,opportunityId,validUntil:'2099-12-31',terms:'Pagamento: 50% na confirmação e 50% na entrega. Prazo e frete a combinar. Proposta de teste sem validade comercial.',internalNotes:'SEGREDO_INTERNO_CUSTO_9281',discount:'0.01',freight:'0.10',freightCost:'0.02',items:[{catalogId:item.id,description:'Paver sintético para teste de arredondamento',unit:'M2',quantity:'0.125',unitPrice:'0.12',unitCost:'0.04'}]};
    assert.equal((await request('','POST',{...input,partyId:randomUUID()})).status,400);
    assert.equal((await request('','POST',{...input,opportunityId:randomUUID()})).status,400);
    assert.equal((await request('', 'POST', { ...input, planning: { ...input.planning, assignmentType: 'PEOPLE', assigneeIds: [actors[2]] } })).status, 400);
    const response=await request('','POST',input);assert.equal(response.status,201);let quote=await response.json()as Quotation;quoteIds.push(quote.id);assert.equal(quote.revisions[0].payload.total,'0.11');assert.equal(quote.revisions[0].payload.margin,'72.73');
    assert.equal(quote.revisions[0].payload.planning?.deliveryDate, '2099-08-01');
    assert.deepEqual(quote.revisions[0].payload.assignedNames, [{ id: team.id, name: team.name }]);
    const route=`/${quote.id}`;
    assert.equal((await request(`${route}/revisions/1/pdf`)).status,200);
    async function change(status:string,note='',headers=commercial,expected=200){const r=await request(status==='APPROVED'?`${route}/approve`:`${route}/status`,status==='APPROVED'?'POST':'PATCH',status==='APPROVED'?{version:quote.version,note}:{version:quote.version,status,note},headers);assert.equal(r.status,expected);if(expected===200||expected===201)quote=await r.json()as Quotation;}
    await change('SENT','Teste',commercial,400);await change('REVIEW');await change('APPROVED','',commercial,403);await change('APPROVED','Conferido',admin,201);
    const frequest=(path:string,method='GET',body?:unknown,headers=commercial)=>fetch(`${base}/financial${path}`,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
    const contractResults=await Promise.all([frequest(`/quotations/${quote.id}/contract`,'POST',{}),frequest(`/quotations/${quote.id}/contract`,'POST',{})]);
    for(const r of contractResults)assert.equal(r.status,201);
    const contracts=await Promise.all(contractResults.map((r)=>r.json())) as {id:string;documentText:string;sourceRevision:number;content:unknown}[];
    assert.equal(contracts[0].id,contracts[1].id);financialIds.push(contracts[0].id);
    assert.ok(contracts[0].documentText.includes('26.736.855/0001-79'));assert.ok(contracts[0].documentText.includes('RN Concretagem LTDA'));assert.equal(contracts[0].sourceRevision,1);
    for(const forbidden of ['Resort dos Canyons','UP STUDIO','1797115','SEGREDO_INTERNO'])assert.ok(!contracts[0].documentText.includes(forbidden));
    assert.equal((await frequest(`/records/${contracts[0].id}/pdf`)).status,200);
    assert.equal((await frequest('?kind=contract','GET',undefined,finance)).status,404);
    assert.equal((await frequest('/records?kind=contract','GET',undefined,finance)).status,200);
    assert.equal((await frequest(`/quotations/${quote.id}/attachments`,'GET',undefined,finance)).status,403);
    const invoiceResponse=await frequest('/records','POST',{kind:'invoice',status:'draft',title:'Nota fiscal sintética',reference:'TEST-001',amount:'150.50',notes:'Cadastro manual',quotationId:quote.id},finance);
    assert.equal(invoiceResponse.status,201);const invoice=await invoiceResponse.json() as {id:string;version:number};financialIds.push(invoice.id);
    const procurementResponse=await frequest('/records','POST',{kind:'procurement',status:'active',title:'Edital sintético',reference:'EDITAL-TESTE',counterparty:'Órgão de demonstração',dueDate:'2099-08-01',notes:'Somente teste'},finance);
    assert.equal(procurementResponse.status,201);const procurement=await procurementResponse.json() as {id:string;version:number};financialIds.push(procurement.id);
    assert.equal((await frequest(`/records/${invoice.id}`,'PUT',{kind:'invoice',status:'completed',title:'Nota fiscal sintética',amount:'150.50',notes:'Atualizada',version:invoice.version},finance)).status,200);
    assert.equal((await frequest(`/records/${invoice.id}`,'PUT',{kind:'invoice',status:'draft',title:'Nota fiscal sintética',notes:'Versão antiga',version:invoice.version},finance)).status,409);
    const attachedBytes=await proposalPdf(quote,quote.revisions[0]);
    const upload=async(owner:string,bytes:Buffer,name:string,headers=commercial)=>{const data=new FormData();data.append('kind','contract');data.append('signed','true');data.append('file',new Blob([new Uint8Array(bytes)],{type:'application/pdf'}),name);const {'content-type':_contentType,...multipartHeaders}=headers;void _contentType;return fetch(`${base}/financial/${owner}/attachments`,{method:'POST',headers:multipartHeaders,body:data});};
    const uploaded=await upload(`quotations/${quote.id}`,attachedBytes,'contrato-assinado.pdf');assert.equal(uploaded.status,201);
    const attachment=await uploaded.json() as {id:string;signed:boolean;bytes?:unknown};assert.equal(attachment.signed,true);assert.equal(attachment.bytes,undefined);
    const downloaded=await frequest(`/quotations/${quote.id}/attachments/${attachment.id}`);assert.equal(downloaded.status,200);assert.equal(downloaded.headers.get('cache-control'),'no-store');assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),attachedBytes);
    assert.equal((await frequest(`/records/${invoice.id}/attachments/${attachment.id}`,'GET',undefined,finance)).status,404);
    assert.equal((await upload(`records/${contracts[0].id}`,Buffer.from('<script>invalid</script>'),'invalid.pdf')).status,400);
    assert.equal((await upload(`records/${contracts[0].id}`,attachedBytes,'contrato.pdf')).status,201);
    const pdfResponse=await request(`${route}/revisions/1/pdf`);assert.equal(pdfResponse.status,200);assert.equal(pdfResponse.headers.get('content-type'),'application/pdf');assert.equal(pdfResponse.headers.get('cache-control'),'no-store');const pdf=Buffer.from(await pdfResponse.arrayBuffer());assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    assert.equal((await request(`${route}/revisions/1/pdf`,'GET',undefined,finance)).status,403);
    await mkdir('../tmp/pdfs',{recursive:true});await writeFile('../tmp/pdfs/rn-proposta-validacao.pdf',pdf);
    const changedCatalog=await request(`/catalog/${item.id}`,'PUT',{...catalogBody,price:'99.00',version:item.version});assert.equal(changedCatalog.status,200);item=await changedCatalog.json()as CatalogItem;
    const revisionBody={...input,planning:{...input.planning,scheduleType:'product',deliveryDate:null,startDate:'2099-08-01',endDate:'2099-08-03'},title:'Proposta revisada',items:[{...input.items[0],quantity:'2.500',unitPrice:'12.30',unitCost:'8.00'}]};
    const simultaneous=await Promise.all(['A','B'].map((title)=>request(route,'PUT',{...revisionBody,title,version:quote.version})));assert.deepEqual(simultaneous.map((r)=>r.status).sort(),[200,409]);quote=await(await request(route)).json()as Quotation;assert.equal(quote.currentRevision,2);assert.equal(quote.revisions[0].payload.planning?.scheduleType,'product');assert.equal(quote.revisions[0].payload.planning?.endDate,'2099-08-03');assert.equal(quote.status,'DRAFT');assert.equal((await frequest(`/quotations/${quote.id}/contract`,'POST',{})).status,400);assert.equal((await frequest(`/records/${contracts[0].id}/pdf`)).status,200);assert.equal(quote.revisions[1].payload.items[0].unitPrice,'0.12');assert.equal(quote.revisions[0].payload.items[0].unitPrice,'12.30');assert.equal((await request(`${route}/revisions/2/pdf`)).status,200);assert.equal((await request(`${route}/revisions/1/pdf`)).status,200);
    await change('REVIEW');await change('APPROVED','',admin,201);await change('SENT','',commercial,400);await change('SENT','Proposta enviada por e-mail em ambiente de teste');await change('ACCEPTED','',commercial,400);await change('ACCEPTED','Cliente sintético confirmou por e-mail; referência TESTE-001');assert.equal((await request(route,'PUT',{...revisionBody,version:quote.version})).status,400);
    const history=await(await request(`${route}/history`)).json()as{total:number;items:{action:string}[]};assert.equal(history.total,8);assert.ok(history.items.some((h)=>h.action==='status.ACCEPTED'));
    assert.equal((await request(route,'DELETE',{version:quote.version})).status,400);
    for (const canceled of [false,true]) {
      const created = await request('','POST',{...input,title:'Orçamento sintético para exclusão'});
      assert.equal(created.status,201);
      let removable = await created.json() as Quotation;
      quoteIds.push(removable.id);
      const deleteRoute = `/${removable.id}`;
      if (canceled) {
        const cancel = await request(`${deleteRoute}/status`,'PATCH',{version:removable.version,status:'CANCELED',note:'Teste de exclusão'});
        assert.equal(cancel.status,200); removable = await cancel.json() as Quotation;
      }
      assert.equal((await request(deleteRoute,'DELETE',{version:removable.version},finance)).status,403);
      assert.equal((await request(deleteRoute,'DELETE',{version:removable.version},{...commercial,'x-csrf-token':'invalid'})).status,403);
      assert.equal((await request(deleteRoute,'DELETE',{version:removable.version+1})).status,409);
      assert.equal((await request(deleteRoute,'DELETE',{version:removable.version})).status,200);
      assert.equal((await request(deleteRoute)).status,404);
      assert.equal(await db.quoteRevision.count({where:{quotationId:removable.id}}),0);
      assert.equal(await db.quoteEvent.count({where:{quotationId:removable.id}}),0);
      assert.equal(await db.auditEvent.count({where:{userId:actors[1],action:`quotations.deleted:${removable.id}`}}),1);
    }
    const linked=await(await request(`?opportunityId=${opportunityId}`)).json()as{total:number};assert.equal(linked.total,1);
    const catalogEventCount=await db.commercialItemEvent.count({where:{itemId:item.id}});assert.equal(catalogEventCount,2);
    const long=structuredClone(quote);const rev=long.revisions[0];rev.payload.items=Array.from({length:60},(_,i)=>({...rev.payload.items[0],description:`${i+1}. Serviço de pavimentação com preparação da base, assentamento e acabamento. `.repeat(3).slice(0,300)}));rev.payload.terms=('Condição comercial detalhada: conferir medidas e disponibilidade com a RN.\n').repeat(40);await writeFile('../tmp/pdfs/rn-proposta-multipagina.pdf',await proposalPdf(long,rev));
  }finally{await app.close();await db.financialRecord.deleteMany({where:{id:{in:financialIds}}});await db.quotation.deleteMany({where:{id:{in:quoteIds}}});await db.team.deleteMany({where:{id:{in:teamIds}}});await db.commercialItem.deleteMany({where:{id:{in:itemIds}}});await db.opportunity.deleteMany({where:{id:opportunityId}});await db.party.deleteMany({where:{id:partyId}});await db.auditEvent.deleteMany({where:{userId:{in:actors}}});await db.session.deleteMany({where:{userId:{in:actors}}});await db.user.deleteMany({where:{id:{in:actors}}});await prisma.onModuleDestroy();}
});

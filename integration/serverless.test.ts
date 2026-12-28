import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const root=resolve(__dirname,'..');
test('bundle compilado carrega API e gera PDFs sem require de módulos ESM',()=>{
 const script=`
 const root=process.argv[1];
 require(root+'/dist/app.module.js');
 const {calculate}=require(root+'/dist/modules/quotations/domain/quotation.js');
 const {proposalPdf}=require(root+'/dist/modules/quotations/infrastructure/proposal-pdf.js');
 const {contractDraft}=require(root+'/dist/modules/quotations/application/contract-draft.js');
 const {contractPdf}=require(root+'/dist/modules/quotations/infrastructure/contract-pdf.js');
 (async()=>{
  const id='11111111-1111-4111-8111-111111111111';
  const payload={...calculate({title:'Documento de teste',validUntil:'2099-12-31',items:[{catalogId:id,description:'Pavimentação de teste',unit:'M2',quantity:'10',unitPrice:'48.00',unitCost:'31.00'}]}),customer:{name:'Cliente de teste'},opportunityTitle:null};
  const revision={revision:1,payload,approvedAt:new Date(),createdAt:new Date(),actorName:'Teste'};
  const quote={id,number:1,title:payload.title,partyId:null,customerName:'Cliente de teste',opportunityId:null,status:'APPROVED',currentRevision:1,version:0,revisions:[revision]};
  const buffers=[await proposalPdf(quote,revision),await contractPdf(contractDraft(quote))];
  if(buffers.some((b)=>b.subarray(0,5).toString()!=='%PDF-'))throw new Error('PDF inválido');
  console.log('API e PDFs compilados: OK');
 })().catch(()=>{console.error('Falha no teste de PDF compilado');process.exitCode=1;});`;
 const output=execFileSync(process.execPath,['--no-experimental-require-module','-e',script,root],{cwd:tmpdir(),encoding:'utf8',timeout:20000,windowsHide:true});
 assert.match(output,/API e PDFs compilados: OK/);
});

test('API compilada responde health/live com configuração de produção sem conexão ao banco',async()=>{
 const port=await new Promise<number>((resolvePort,reject)=>{const server=createServer();server.on('error',reject);server.listen(0,'127.0.0.1',()=>{const address=server.address();if(!address||typeof address==='string')return reject(new Error('Porta indisponível'));const port=address.port;server.close(()=>resolvePort(port));});});
 const child=spawn(process.execPath,['--no-experimental-require-module',resolve(root,'dist/main.js')],{cwd:root,windowsHide:true,env:{...process.env,NODE_ENV:'production',APP_ORIGINS:'https://rn.example',DATABASE_URL:'postgresql://unused:unused@127.0.0.1:1/unavailable',HOST:'127.0.0.1',PORT:String(port)}});
 child.stdout.resume();child.stderr.resume();
 try{
  let response:Response|undefined;
  for(let attempt=0;attempt<40;attempt++){if(child.exitCode!==null)throw new Error('API encerrou antes de responder');try{response=await fetch(`http://127.0.0.1:${port}/api/v1/health/live`,{signal:AbortSignal.timeout(1000)});break;}catch{await new Promise((r)=>setTimeout(r,150));}}
  assert.ok(response,'API deve iniciar');assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'ok',service:'rn-admin-api'});
 }finally{child.kill();}
});

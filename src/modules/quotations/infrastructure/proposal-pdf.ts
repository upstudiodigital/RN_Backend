import PDFDocument from 'pdfkit';
import type { Quotation, Revision } from '../application/quotation.repository';
const money=(value:string)=>{const [whole,fraction]=value.split('.');return 'R$ '+whole.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+fraction;};
export function proposalPdf(quote:Quotation, revision:Revision):Promise<Buffer> {
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:'A4',margins:{top:48,bottom:60,left:48,right:48},bufferPages:true,info:{Title:`RN - Orçamento ${quote.number} revisão ${revision.revision}`,Author:'RN Concretagem'}});
    const chunks:Buffer[]=[];doc.on('data',(chunk:Buffer)=>chunks.push(chunk));doc.on('error',reject);doc.on('end',()=>resolve(Buffer.concat(chunks)));
    const data=revision.payload;const width=499;
    const heading=()=>{doc.fillColor('#ca2439').font('Helvetica-Bold').fontSize(20).text('RN CONCRETAGEM');doc.fillColor('#20252c').fontSize(12).text(`PROPOSTA COMERCIAL  |  Nº ${String(quote.number).padStart(5,'0')}  |  Rev. ${revision.revision}`);doc.moveDown();};
    heading();if(revision.revision!==quote.currentRevision)doc.font('Helvetica-Bold').fontSize(10).fillColor('#a51f30').text('REVISÃO HISTÓRICA - confira a proposta atual com a RN.').moveDown();doc.fillColor('#20252c').font('Helvetica-Bold').fontSize(14).text(data.title,{width});doc.moveDown(0.6);doc.fontSize(10).text(`Cliente: ${data.customer.name}`,{width});doc.font('Helvetica');
    for(const line of [data.customer.document?`CPF/CNPJ: ${data.customer.document}`:'',[data.customer.street,data.customer.number,data.customer.city,data.customer.state].filter(Boolean).join(' - '),[data.customer.email,data.customer.phone].filter(Boolean).join(' | '),`Validade: ${data.validUntil.split('-').reverse().join('/')}`]) if(line) doc.text(line,{width});
    const dateLabel = (value: string) => value.split('-').reverse().join('/');
    if (data.planning?.deliveryDate) doc.text(`Entrega prevista: ${dateLabel(data.planning.deliveryDate)}`, { width });
    if (data.planning?.startDate && data.planning.endDate) {
      const label = data.planning.scheduleType === 'product' ? 'Intervalo de entrega' : 'Execução prevista';
      doc.text(`${label}: ${dateLabel(data.planning.startDate)} a ${dateLabel(data.planning.endDate)}`, { width });
    }
    doc.moveDown();
    const tableHeader=()=>{const y=doc.y;doc.rect(48,y,width,22).fill('#eef0f3');doc.fillColor('#20252c').font('Helvetica-Bold').fontSize(9);doc.text('Descrição / unidade',55,y+7,{width:250});doc.text('Qtd.',312,y+7,{width:55,align:'right'});doc.text('Unitário',375,y+7,{width:76,align:'right'});doc.text('Total',457,y+7,{width:83,align:'right'});doc.y=y+30;};
    tableHeader();
    for(const item of data.items){doc.font('Helvetica').fontSize(9);const description=`${item.description} (${item.unit})`;const h=Math.max(doc.heightOfString(description,{width:245}),22)+12;if(doc.y+h>740){doc.addPage();heading();tableHeader();}const y=doc.y;doc.text(description,55,y,{width:245});doc.text(item.quantity.replace('.',','),306,y,{width:61,align:'right'});doc.text(money(item.unitPrice),370,y,{width:81,align:'right'});doc.text(money(item.lineTotal),456,y,{width:84,align:'right'});doc.moveTo(48,y+h-5).lineTo(547,y+h-5).strokeColor('#dfe2e6').stroke();doc.y=y+h;}
    if(doc.y>600){doc.addPage();heading();}doc.moveDown();doc.font('Helvetica').fontSize(10);
    for(const [label,value] of [['Subtotal',data.subtotal],['Desconto',data.discount],['Frete',data.freight],['TOTAL',data.total]]){doc.font(label==='TOTAL'?'Helvetica-Bold':'Helvetica').text(`${label}: ${money(value)}`,48,doc.y,{width,align:'right'});doc.moveDown(0.3);}
    doc.moveDown();doc.font('Helvetica-Bold').text('Condições comerciais',48,doc.y,{width});doc.moveDown(0.5);doc.font('Helvetica').fontSize(10).text(data.terms,{width,lineGap:3});doc.moveDown();doc.fontSize(8).fillColor('#606772').text('Proposta comercial aprovada internamente. Aceite do cliente e programação dependem de confirmação pela RN. Este documento não é nota fiscal.',{width});
    const pages=doc.bufferedPageRange();for(let i=0;i<pages.count;i++){doc.switchToPage(i);const bottom=doc.page.margins.bottom;doc.page.margins.bottom=0;doc.font('Helvetica').fontSize(8).fillColor('#606772').text(`RN | Orçamento ${quote.number} - revisão ${revision.revision} | Página ${i+1} de ${pages.count}`,48,790,{width,lineBreak:false});doc.page.margins.bottom=bottom;}doc.end();
  });
}

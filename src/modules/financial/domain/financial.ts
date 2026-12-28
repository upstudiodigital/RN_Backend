import { date, object, oneOf, scaled, text, uuid } from '../../quotations/domain/quotation';
export const RECORD_KINDS=['contract','procurement','invoice'] as const;
export const RECORD_STATUSES=['draft','active','completed','canceled'] as const;
export const CONTRACT_STATUSES=['active','review','approved','signed','canceled'] as const;
export function contractOverdue(kind:string,status:string,dueDate:string|null,today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'})){return kind==='contract'&&status!=='canceled'&&!!dueDate&&dueDate<today;}
export const ATTACHMENT_KINDS=['quotation','contract','procurement','invoice','other'] as const;
export type RecordKind=typeof RECORD_KINDS[number];
export type Owner={quotationId:string;recordId?:never}|{recordId:string;quotationId?:never};
export function recordInput(body:unknown){const b=object(body,['version','kind','status','title','reference','counterparty','amount','issueDate','dueDate','notes','quotationId','documentText']);const amount=b.amount==null||b.amount===''?null:text(b.amount,16,'o valor');if(amount!==null)scaled(amount);return {kind:oneOf(b.kind,RECORD_KINDS),status:b.kind==='contract'?oneOf(b.status,CONTRACT_STATUSES):oneOf(b.status,RECORD_STATUSES),title:text(b.title,160,'o título',true),reference:text(b.reference,120,'a referência')||null,counterparty:text(b.counterparty,200,'a outra parte')||null,amount,issueDate:b.issueDate?date(b.issueDate):null,dueDate:b.dueDate?date(b.dueDate):null,documentText:b.documentText==null?null:text(b.documentText,100000,'o texto do contrato'),notes:text(b.notes,10000,'as observações'),quotationId:b.quotationId?uuid(b.quotationId):null};}
export type RecordInput=ReturnType<typeof recordInput>;
export interface FinancialRecord extends RecordInput {id:string;version:number;sourceRevision:number|null;content:unknown;createdAt:string;}
export interface Attachment {id:string;kind:typeof ATTACHMENT_KINDS[number];fileName:string;mimeType:string;size:number;signed:boolean;actorName:string;createdAt:string;}

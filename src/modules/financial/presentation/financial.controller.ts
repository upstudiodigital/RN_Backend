import { Body, Catch, Controller, Get, Inject, Param, Post, Put, Query, Req, Res, UploadedFile, UseFilters, UseInterceptors, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { RequirePermissions, type SessionRequest } from '../../identity/identity.contract';
import { QuoteError, uuid, version, object } from '../../quotations/domain/quotation';
import { ManageFinancial } from '../application/manage-financial';
import { contractPdf } from '../../quotations/infrastructure/contract-pdf';
import type { ContractDraft } from '../../quotations/application/contract-draft';
@Catch(QuoteError)
class FinancialFilter implements ExceptionFilter{catch(e:QuoteError,h:ArgumentsHost){h.switchToHttp().getResponse<Response>().status(e.code==='NOT_FOUND'?404:e.code==='STALE'?409:400).json({message:e.message,code:e.code});}}
const actor=(r:SessionRequest)=>({id:r.identity!.user.id,name:r.identity!.user.name});
const currentPage=(p:unknown)=>{if(p==null)return 1;if(typeof p!=='string'||!/^\d{1,4}$/.test(p)||Number(p)<1)throw new QuoteError('INVALID','Página inválida.');return Number(p);};
const upload=()=>UseInterceptors(FileInterceptor('file',{storage:memoryStorage(),limits:{fileSize:10485760,files:1,fields:2,fieldSize:100}}));
function sendFile(r:Response,file:{bytes:Buffer;mimeType:string;fileName:string}){r.set({'Content-Type':file.mimeType,'Content-Disposition':`attachment; filename="documento"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).send(file.bytes);}
@Controller('financial') @RequirePermissions('financial:read') @UseFilters(FinancialFilter)
export class FinancialController {
 constructor(@Inject(ManageFinancial)private readonly records:ManageFinancial){}
 @Get('records') list(@Query('kind')kind:unknown,@Query('search')search:unknown,@Query('page')page:unknown){return this.records.list(kind,search,currentPage(page));}
 @Get('records/:id') get(@Param('id')id:string){return this.records.get(uuid(id));}
 @Post('records') @RequirePermissions('financial:write') save(@Body()body:unknown,@Req()r:SessionRequest){return this.records.save(null,0,body,actor(r));}
 @Put('records/:id') @RequirePermissions('financial:write') update(@Param('id')id:string,@Body()body:unknown,@Req()r:SessionRequest){return this.records.save(uuid(id),version((body as {version?:unknown})?.version),body,actor(r));}
 @Post('quotations/:id/contract') @RequirePermissions('quotations:write') generate(@Param('id')id:string,@Body()body:unknown,@Req()r:SessionRequest){object(body,[]);return this.records.generate(uuid(id),actor(r));}
 @Get('records/:id/pdf') async pdf(@Param('id')id:string,@Res()r:Response){const row=await this.records.get(uuid(id));if(row.kind!=='contract'||!row.content)throw new QuoteError('INVALID','Este registro não possui minuta gerada.');const source=row.content as ContractDraft;const draft=row.documentText?{...source,missing:[],sections:[{title:'Contrato de prestação de serviços',text:row.documentText}]}:source;const bytes=await contractPdf(draft);sendFile(r,{bytes,mimeType:'application/pdf',fileName:`RN-Contrato-${row.id}.pdf`});}
 @Get('records/:id/attachments') attachments(@Param('id')id:string){return this.records.attachments({recordId:uuid(id)});}
 @Post('records/:id/attachments') @RequirePermissions('financial:write') @upload() upload(@Param('id')id:string,@UploadedFile()file:Express.Multer.File|undefined,@Body()b:{kind?:unknown;signed?:unknown},@Req()r:SessionRequest){return this.records.upload({recordId:uuid(id)},file,b.kind,b.signed,actor(r));}
 @Get('records/:id/attachments/:fileId') async download(@Param('id')id:string,@Param('fileId')fileId:string,@Res()r:Response){sendFile(r,await this.records.download({recordId:uuid(id)},uuid(fileId)));}
 @Get('quotations/:id/attachments') @RequirePermissions('quotations:read') quoteAttachments(@Param('id')id:string){return this.records.attachments({quotationId:uuid(id)});}
 @Post('quotations/:id/attachments') @RequirePermissions('quotations:write') @upload() quoteUpload(@Param('id')id:string,@UploadedFile()file:Express.Multer.File|undefined,@Body()b:{kind?:unknown;signed?:unknown},@Req()r:SessionRequest){return this.records.upload({quotationId:uuid(id)},file,b.kind,b.signed,actor(r));}
 @Get('quotations/:id/attachments/:fileId') @RequirePermissions('quotations:read') async quoteDownload(@Param('id')id:string,@Param('fileId')fileId:string,@Res()r:Response){sendFile(r,await this.records.download({quotationId:uuid(id)},uuid(fileId)));}
}

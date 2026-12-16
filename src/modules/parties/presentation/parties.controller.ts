import { BadRequestException, Body, Controller, Get, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import { RequirePermissions, type SessionRequest } from '../../identity/identity.contract';
import { ManageParties } from '../application/manage-parties';
import { PartyExceptionFilter } from './party-exception.filter';
import { pageNumber, partyId, partyQuery } from './party-query';

@Controller('parties')
@RequirePermissions('parties:read')
@UseFilters(PartyExceptionFilter)
export class PartiesController {
  constructor(@Inject(ManageParties) private readonly parties: ManageParties) {}
  @Get()
  list(@Query() query: Record<string, unknown>) { return this.parties.list(partyQuery(query)); }
  @Get(':id')
  get(@Param('id') id: string) { return this.parties.get(partyId(id)); }
  @Get(':id/history')
  history(@Param('id') id: string, @Query('page') page: unknown) { return this.parties.history(partyId(id), pageNumber(page)); }
  @Post()
  @RequirePermissions('parties:write')
  create(@Body() body: unknown, @Req() request: SessionRequest) { const actor = request.identity!.user; return this.parties.create(body, { id: actor.id, name: actor.name }); }
  @Put(':id')
  @RequirePermissions('parties:write')
  update(@Param('id') id: string, @Body() body: unknown, @Req() request: SessionRequest) {
    const version = body && typeof body === 'object' ? (body as { version?: unknown }).version : undefined;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) throw new BadRequestException('Versão inválida');
    const actor = request.identity!.user;
    return this.parties.update(partyId(id), version, body, { id: actor.id, name: actor.name });
  }
}

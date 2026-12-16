import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { PartyError } from '../domain/party';
@Catch(PartyError)
export class PartyExceptionFilter implements ExceptionFilter {
  catch(error: PartyError, host: ArgumentsHost) {
    const status = error.code === 'INVALID' ? 400 : error.code === 'NOT_FOUND' ? 404 : 409;
    host.switchToHttp().getResponse<Response>().status(status).json({ statusCode: status, code: error.code, message: error.message, field: error.field });
  }
}

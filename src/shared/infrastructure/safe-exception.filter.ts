import {
  ArgumentsHost,
  Catch,
  HttpException,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Response } from "express";

@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    // Não encaminhar mensagens de Prisma, conexão, cookies ou payloads para resposta/logs.
    if (error instanceof HttpException) {
      response.status(error.getStatus()).json(error.getResponse());
      return;
    }
    response
      .status(503)
      .json({
        statusCode: 503,
        message: "Serviço temporariamente indisponível. Tente novamente.",
      });
  }
}

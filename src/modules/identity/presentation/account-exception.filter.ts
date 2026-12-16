import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { AccountError } from '../domain/accounts';
const errors = {
  NOT_FOUND: [404, 'Usuário não encontrado'], EMAIL_EXISTS: [409, 'Este e-mail já está cadastrado'],
  LAST_ADMIN: [409, 'É necessário manter ao menos um administrador ativo'], SELF_ACCESS: [409, 'Use a troca da sua senha; seu próprio acesso e perfil devem ser mantidos'],
  STALE: [409, 'Este cadastro mudou. Atualize a lista antes de tentar novamente'], FORBIDDEN: [403, 'Acesso não permitido'],
  INVALID_PASSWORD: [400, 'Senha atual incorreta'], SAME_PASSWORD: [400, 'A nova senha deve ser diferente da anterior'],
} as const;
@Catch(AccountError)
export class AccountExceptionFilter implements ExceptionFilter {
  catch(error: AccountError, host: ArgumentsHost) {
    const [status, message] = errors[error.code];
    host.switchToHttp().getResponse<Response>().status(status).json({ statusCode: status, message, code: error.code });
  }
}

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { timingSafeEqual } from "node:crypto";
import { Authenticate } from "../application/authenticate";
import { InvalidSession } from "../domain/identity";
import type { Permission } from "../domain/permissions";
import {
  PUBLIC_ROUTE,
  REQUIRED_PERMISSIONS,
  PASSWORD_CHANGE_ALLOWED,
} from "./auth-policy";
import { allowedOrigins, cookieName } from "./config";
import type { SessionRequest } from "./session-request";

@Injectable()
export class IdentityGuard implements CanActivate {
  private readonly origins = allowedOrigins();
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Authenticate) private readonly auth: Authenticate,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const response = context
      .switchToHttp()
      .getResponse<{ setHeader: (name: string, value: string) => void }>();
    response.setHeader("Cache-Control", "no-store");
    const mutates = !["GET", "HEAD", "OPTIONS"].includes(request.method);
    if (
      mutates &&
      (!request.headers.origin ||
        !this.origins.includes(request.headers.origin))
    )
      throw new ForbiddenException("Origem não permitida");
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, targets))
      return true;
    const raw = (request.cookies as Record<string, unknown> | undefined)?.[
      cookieName()
    ];
    if (typeof raw !== "string")
      throw new UnauthorizedException("Sessão necessária");
    try {
      request.identity = await this.auth.session(raw);
    } catch (error) {
      if (error instanceof InvalidSession)
        throw new UnauthorizedException("Sessão inválida ou expirada");
      throw error;
    }
    const required = this.reflector.getAllAndOverride<Permission[]>(
      REQUIRED_PERMISSIONS,
      targets,
    );
    if (
      request.identity.user.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(
        PASSWORD_CHANGE_ALLOWED,
        targets,
      )
    )
      throw new ForbiddenException({
        message: "Troque a senha temporária para continuar",
        code: "PASSWORD_CHANGE_REQUIRED",
      });
    if (
      !required?.length ||
      !required.every((p) => request.identity!.user.permissions.includes(p))
    )
      throw new ForbiddenException("Acesso não permitido");
    if (mutates) {
      const csrf = request.headers["x-csrf-token"];
      const expected = request.identity.csrfToken;
      if (
        typeof csrf !== "string" ||
        !/^[a-f0-9]{64}$/.test(csrf) ||
        !timingSafeEqual(Buffer.from(csrf), Buffer.from(expected))
      )
        throw new ForbiddenException("Confirmação de sessão inválida");
    }
    return true;
  }
}

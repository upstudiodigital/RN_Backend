import type { Request } from 'express';
import type { SessionUser } from '../domain/identity';
export interface SessionRequest extends Request {
  identity?: { sessionId: string; user: SessionUser; csrfToken: string; expiresAt: Date };
}

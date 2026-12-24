import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';

export type HubRequest = Request & { hubUser: { id: string; email: string } };
@Injectable()
export class IdentityGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<HubRequest>();
    const header = req.headers.authorization;
    if (!header || !/^Bearer [^ ]+$/.test(header)) throw new UnauthorizedException();
    const base = process.env.ARCLINE_INTERNAL_URL || 'http://localhost:14301';
    let response: globalThis.Response;
    try {
      response = await fetch(base.replace(/\/$/, '') + '/api/auth/me', {
        headers: { Authorization: header }, signal: AbortSignal.timeout(5000), redirect: 'error',
      });
    } catch { throw new ServiceUnavailableException('Identity service unavailable'); }
    if (response.status === 401 || response.status === 403) throw new UnauthorizedException();
    if (!response.ok) throw new ServiceUnavailableException('Identity service unavailable');
    const user = await response.json().catch(() => null) as { id?: unknown; email?: unknown } | null;
    if (!user || typeof user.id !== 'string' || typeof user.email !== 'string') throw new UnauthorizedException();
    req.hubUser = { id: user.id, email: user.email };
    return true;
  }
}

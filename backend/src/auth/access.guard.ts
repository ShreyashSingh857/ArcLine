import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma.service';

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly db: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const match = /^Bearer ([^ ]+)$/.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException();
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; email: string; sid: string }>(match[1]);
      if (typeof payload.sub !== 'string' || typeof payload.email !== 'string' || typeof payload.sid !== 'string') throw new Error('Invalid claims');
      const session = await this.db.session.findFirst({ where: {
        id: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() },
      }, select: { id: true } });
      if (!session) throw new Error('Inactive session');
      request.user = { id: payload.sub, email: payload.email };
      return true;
    } catch { throw new UnauthorizedException(); }
  }
}

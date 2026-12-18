import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma.service';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const lifetime = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(private readonly db: PrismaService, private readonly jwt: JwtService) {}
  async register(email: string, password: string) {
    email = email.trim().toLowerCase();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    try {
      const user = await this.db.user.create({ data: { email, passwordHash } });
      return { id: user.id, email: user.email };
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Email already registered');
      throw error;
    }
  }
  async login(email: string, password: string) {
    const user = await this.db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user || !(await argon2.verify(user.passwordHash, password))) throw new UnauthorizedException();
    const secret = token();
    const session = await this.db.session.create({ data: {
      userId: user.id, refreshTokenHash: hash(secret), expiresAt: new Date(Date.now() + lifetime),
    } });
    return this.result(user, session.id, secret);
  }
  private async result(user: { id: string; email: string }, id: string, secret: string) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, sid: id });
    return { body: { accessToken, user: { id: user.id, email: user.email } }, cookie: id + '.' + secret };
  }
  async refresh(cookie: string) {
    const [id, secret, extra] = (cookie ?? '').split('.');
    if (!id || !secret || extra) throw new UnauthorizedException();
    const session = await this.db.session.findUnique({ where: { id }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) throw new UnauthorizedException();
    const next = token();
    // Conditional update makes concurrent reuse of an old refresh token fail.
    const changed = await this.db.session.updateMany({ where: {
      id, refreshTokenHash: hash(secret), revokedAt: null, expiresAt: { gt: new Date() },
    }, data: { refreshTokenHash: hash(next) } });
    if (changed.count !== 1) throw new UnauthorizedException();
    return this.result(session.user, id, next);
  }
  async logout(cookie: string) {
    const [id, secret, extra] = (cookie ?? '').split('.');
    if (!id || !secret || extra) return;
    await this.db.session.updateMany({ where: { id, refreshTokenHash: hash(secret), revokedAt: null },
      data: { revokedAt: new Date() } });
  }
}

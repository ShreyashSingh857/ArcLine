import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuthService } from './auth.service';
import { AccessGuard } from './access.guard';

describe('AuthService refresh rotation', () => {
  const hash = (s: string) => createHash('sha256').update(s).digest('hex');
  const db = { session: { findUnique: jest.fn(), updateMany: jest.fn() } };
  const jwt = { signAsync: jest.fn().mockResolvedValue('access') };
  const service = new AuthService(db as never, jwt as never);
  beforeEach(() => {
    jest.clearAllMocks();
    db.session.findUnique.mockResolvedValue({
      id: 'session', user: { id: 'user', email: 'user@example.com' },
      revokedAt: null, expiresAt: new Date(Date.now() + 60000),
    });
    db.session.updateMany.mockResolvedValue({ count: 1 });
  });
  it('rotates the token using a conditional update', async () => {
    const result = await service.refresh('session.old');
    expect(result.cookie).not.toBe('session.old');
    expect(db.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'session', refreshTokenHash: hash('old'), revokedAt: null }),
    }));
    expect(result.body.user.id).toBe('user');
  });
  it('rejects a reused token or concurrent rotation', async () => {
    db.session.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.refresh('session.old')).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('rejects expired and malformed sessions', async () => {
    db.session.findUnique.mockResolvedValue({ expiresAt: new Date(0), revokedAt: null });
    await expect(service.refresh('session.old')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refresh('malformed')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });
  it('revokes only a matching refresh token', async () => {
    await service.logout('session.old');
    expect(db.session.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'session', refreshTokenHash: hash('old'), revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    }));
  });
});

describe('AccessGuard', () => {
  it('rejects missing and invalid bearer tokens', async () => {
    const jwt = { verifyAsync: jest.fn().mockRejectedValue(new Error('invalid')) };
    const guard = new AccessGuard(jwt as never, {} as never);
    const context = (authorization?: string) => ({
      switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
    });
    await expect(guard.canActivate(context() as never)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(guard.canActivate(context('Bearer invalid') as never)).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('rejects revoked sessions even when the JWT is valid', async () => {
    const jwt = { verifyAsync: jest.fn().mockResolvedValue({ sub: 'user', email: 'u@example.com', sid: 'session' }) };
    const db = { session: { findFirst: jest.fn().mockResolvedValue(null) } };
    const guard = new AccessGuard(jwt as never, db as never);
    const context = { switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer valid' } }) }) };
    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.session.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'session', userId: 'user', revokedAt: null }),
    }));
  });
});

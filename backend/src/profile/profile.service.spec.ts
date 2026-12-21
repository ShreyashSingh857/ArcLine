import { BadRequestException, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../prisma.service';
import { ProfileService } from './profile.service';

describe('ProfileService', () => {
  const db = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    userAvatar: { upsert: jest.fn(), findUnique: jest.fn(), deleteMany: jest.fn() },
  };
  const service = new ProfileService(db as unknown as PrismaService);
  const user = { id: 'user-1', email: 'user@example.com', displayName: null, bio: '', avatar: null };
  beforeEach(() => { jest.resetAllMocks(); db.user.findUnique.mockResolvedValue(user); });

  it('returns profile metadata without image bytes', async () => {
    expect(await service.get('user-1')).toEqual({ id: user.id, email: user.email, displayName: null, bio: '', avatarUpdatedAt: null });
    expect(db.user.findUnique.mock.calls[0][0].select.avatar).toEqual({ select: { updatedAt: true } });
  });
  it('trims editable details and only updates the current user', async () => {
    await service.update('user-1', { displayName: '  Ada  ', bio: '  hello  ' });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: { displayName: 'Ada', bio: 'hello' }, select: { id: true } });
  });
  it('normalizes valid images and scopes storage to the current user', async () => {
    const input = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#abc' } }).png().toBuffer();
    await service.upload('user-1', input);
    const saved = db.userAvatar.upsert.mock.calls[0][0];
    expect(saved.where).toEqual({ userId: 'user-1' });
    const metadata = await sharp(saved.create.data).metadata();
    expect([metadata.format, metadata.width, metadata.height]).toEqual(['webp', 256, 256]);
  });
  it('rejects missing, oversized and invalid images', async () => {
    for (const input of [undefined, Buffer.alloc(2 * 1024 * 1024 + 1), Buffer.from('not an image')])
      await expect(service.upload('user-1', input)).rejects.toBeInstanceOf(BadRequestException);
    expect(db.userAvatar.upsert).not.toHaveBeenCalled();
  });
  it('reads and removes only the current user avatar', async () => {
    db.userAvatar.findUnique.mockResolvedValue(null);
    await expect(service.avatar('user-2')).rejects.toBeInstanceOf(NotFoundException);
    await service.remove('user-1');
    expect(db.userAvatar.findUnique).toHaveBeenCalledWith({ where: { userId: 'user-2' }, select: { data: true } });
    expect(db.userAvatar.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });
});

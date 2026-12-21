import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../prisma.service';

const profileSelect = {
  id: true, email: true, displayName: true, bio: true,
  avatar: { select: { updatedAt: true } },
} as const;

@Injectable()
export class ProfileService {
  constructor(private readonly db: PrismaService) {}

  async get(id: string) {
    const user = await this.db.user.findUnique({ where: { id }, select: profileSelect });
    if (!user) throw new NotFoundException('Profile not found');
    const { avatar, ...profile } = user;
    return { ...profile, avatarUpdatedAt: avatar?.updatedAt ?? null };
  }

  async update(id: string, input: { displayName?: string; bio?: string }) {
    const data = {
      ...(input.displayName === undefined ? {} : { displayName: input.displayName.trim() || null }),
      ...(input.bio === undefined ? {} : { bio: input.bio.trim() }),
    };
    await this.db.user.update({ where: { id }, data, select: { id: true } });
    return this.get(id);
  }

  async upload(id: string, file?: Buffer) {
    if (!file?.length || file.length > 2 * 1024 * 1024) throw new BadRequestException('Choose an image up to 2 MB');
    let data: Uint8Array<ArrayBuffer>;
    try {
      const image = sharp(file, { limitInputPixels: 16_000_000, failOn: 'error' });
      const metadata = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) > 1)
        throw new Error('Unsupported image');
      data = new Uint8Array(await image.rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 82 }).toBuffer());
    } catch {
      throw new BadRequestException('Choose a valid still JPEG, PNG or WebP image up to 16 megapixels');
    }
    await this.db.userAvatar.upsert({ where: { userId: id }, create: { userId: id, data }, update: { data } });
    return this.get(id);
  }

  async avatar(id: string) {
    const avatar = await this.db.userAvatar.findUnique({ where: { userId: id }, select: { data: true } });
    if (!avatar) throw new NotFoundException('Avatar not found');
    return Buffer.from(avatar.data);
  }

  async remove(id: string) {
    await this.db.userAvatar.deleteMany({ where: { userId: id } });
    return this.get(id);
  }
}

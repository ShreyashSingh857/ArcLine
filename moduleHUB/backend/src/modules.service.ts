import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Database } from './database';
import { Storage } from './storage';
import { validateConcreteArchive } from './concrete-manifest';
import { Readable } from 'node:stream';
import { readZipFiles } from './zip-files';
import { sourcePreview } from './source-preview';

@Injectable()
export class ModulesService {
  constructor(private readonly db: Database, private readonly storage: Storage) {}
  private visible(userId: string) { return { OR: [{ visibility: 'public' }, { ownerId: userId }] }; }
  private listing(m: { id: string; name: string; description: string; versionId: string; version: string; visibility: string; ownerId: string; isDemo: boolean; manifest?: unknown; digest?: string | null }) {
    const { id, name, description, versionId, version, visibility, ownerId, isDemo } = m;
    return { id, name, description, versionId, version, visibility, ownerId, isDemo, manifest: m.manifest ?? null, digest: m.digest ?? null };
  }
  async list(userId: string) {
    return (await this.db.module.findMany({ where: this.visible(userId), orderBy: { createdAt: 'desc' } })).map(m => this.listing(m));
  }
  async get(userId: string, id: string) {
    const m = await this.db.module.findFirst({ where: { id, ...this.visible(userId) } });
    if (!m) throw new NotFoundException();
    return m;
  }
  async detail(userId: string, id: string) { return this.listing(await this.get(userId, id)); }
  async upload(userId: string, dto: { name: string; description: string; version: string; visibility: string }, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('ZIP file required');
    const manifest = validateConcreteArchive(file.buffer);
    if (dto.version !== manifest.version) throw new BadRequestException('Upload version must match manifest version');
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    const key = 'modules/' + randomUUID() + '.zip';
    await this.storage.put(key, file.buffer);
    try {
      const m = await this.db.module.create({ data: { ...dto, manifest: manifest as never, ownerId: userId, objectKey: key, digest } });
      return this.listing(m);
    } catch (error) {
      // Best effort cleanup if the metadata transaction fails.
      await this.storage.remove(key).catch(() => {});
      throw error;
    }
  }
  async source(userId: string, id: string) {
    const m = await this.get(userId, id);
    if (!m.objectKey) throw new NotFoundException();
    const body = await this.storage.get(m.objectKey);
    if (!body) throw new NotFoundException();
    if (!(body instanceof Readable)) throw new NotFoundException();
    return body;
  }
  async browse(userId: string, id: string, path?: string) {
    const source = await this.source(userId, id);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of source) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > 8 * 1024 * 1024) throw new BadRequestException('Source archive exceeds the browsing limit');
      chunks.push(bytes);
    }
    const files = readZipFiles(Buffer.concat(chunks));
    return sourcePreview(files, path);
  }
  async threads(userId: string, id: string) {
    await this.get(userId, id);
    return this.db.thread.findMany({ where: { moduleId: id }, include: { replies: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'desc' } });
  }
  async thread(userId: string, id: string, dto: { title: string; body: string }) {
    await this.get(userId, id);
    return this.db.thread.create({ data: { ...dto, moduleId: id, authorId: userId }, include: { replies: true } });
  }
  async reply(userId: string, id: string, threadId: string, body: string) {
    await this.get(userId, id);
    if (!await this.db.thread.findFirst({ where: { id: threadId, moduleId: id } })) throw new NotFoundException();
    return this.db.reply.create({ data: { threadId, body, authorId: userId } });
  }
}

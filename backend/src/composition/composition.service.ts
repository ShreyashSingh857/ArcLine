import { BadRequestException, ConflictException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CompositionFormatError, parseComposition } from './format';
import { exampleComposition } from './seed';
import { CompositionDocument } from './types';
import { validateComposition } from './validate';

@Injectable()
export class CompositionService {
  constructor(private readonly db: PrismaService) {}

  private async stored(ownerId: string, id: string) {
    const project = await this.db.project.findFirst({
      where: { id, ownerId }, select: { composition: true, compositionRevision: true },
    });
    if (!project) throw new NotFoundException('Project not found');
    try {
      const doc = parseComposition({ ...(project.composition as object), revision: project.compositionRevision });
      if (doc.revision === 0 && !doc.contracts.length && !doc.drivers.length && !doc.modules.length && !doc.blueprints.length)
        return exampleComposition();
      return doc;
    } catch (error) {
      if (error instanceof CompositionFormatError) throw new InternalServerErrorException('Unsupported stored composition');
      throw error;
    }
  }

  get(ownerId: string, id: string) { return this.stored(ownerId, id); }

  private parse(input: unknown): CompositionDocument {
    try { return parseComposition(input); }
    catch (error) {
      if (error instanceof CompositionFormatError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  async save(ownerId: string, id: string, input: unknown) {
    await this.stored(ownerId, id); // Check ownership and refuse to overwrite unknown stored versions.
    const { revision, ...document } = this.parse(input);
    const result = await this.db.project.updateMany({
      where: { id, ownerId, compositionRevision: revision },
      data: { composition: document as never, compositionRevision: { increment: 1 } },
    });
    if (!result.count) throw new ConflictException('Composition changed elsewhere. Reload before saving.');
    return { ...document, revision: revision + 1 };
  }

  async validate(ownerId: string, id: string, input: unknown) {
    await this.stored(ownerId, id);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid preview request');
    const body = input as Record<string, unknown>;
    if (Object.keys(body).some(k => !['blueprintId', 'document'].includes(k)) || typeof body.blueprintId !== 'string' || body.blueprintId.length > 100)
      throw new BadRequestException('A blueprint ID and document are required');
    // Unsaved drafts may be previewed. A future build must revalidate a saved snapshot.
    return validateComposition(this.parse(body.document), body.blueprintId);
  }
}

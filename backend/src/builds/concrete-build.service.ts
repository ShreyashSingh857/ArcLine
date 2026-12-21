import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ecommerceComposition } from '../composition/ecommerce-profile';
import { PrismaService } from '../prisma.service';
import { concreteSnapshot } from '../build-worker/concrete-bundle';

@Injectable()
export class ConcreteBuildService {
  constructor(private readonly db: PrismaService) {}
  async profile(ownerId: string, projectId: string) {
    const project = await this.db.project.findFirst({ where: { id: projectId, ownerId }, select: { id: true } });
    if (!project) throw new NotFoundException('Project not found');
    return ecommerceComposition();
  }
  async create(ownerId: string, projectId: string, input: unknown) {
    const project = await this.db.project.findFirst({ where: { id: projectId, ownerId },
      select: { composition: true, compositionRevision: true } });
    if (!project) throw new NotFoundException('Project not found');
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(k => k !== 'blueprintId') ||
        typeof (input as { blueprintId?: unknown }).blueprintId !== 'string' ||
        !(input as { blueprintId: string }).blueprintId.length ||
        (input as { blueprintId: string }).blueprintId.length > 100)
      throw new BadRequestException('A saved blueprint ID is required');
    let snapshot;
    try {
      snapshot = concreteSnapshot({ ...(project.composition as object), revision: project.compositionRevision },
        (input as { blueprintId: string }).blueprintId);
    } catch {
      throw new BadRequestException('Save a valid supported ecommerce blueprint before building');
    }
    const build = await this.db.build.create({ data: { projectId, revision: project.compositionRevision, snapshot: snapshot as never } });
    return { id: build.id, revision: build.revision, status: build.status };
  }
}

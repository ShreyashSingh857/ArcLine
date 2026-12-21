import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ProjectsService } from '../projects/projects.service';
import { PrismaService } from '../prisma.service';
import { generateNodePrisma } from '../generation/node-prisma.generator';

@Injectable()
export class BuildsService {
  constructor(private readonly projects: ProjectsService, private readonly db: PrismaService) {}

  // Generate source from the authorized saved revision. Execution belongs in an isolated worker.
  async preview(userId: string, projectId: string) {
    const model = await this.projects.dataModel(userId, projectId);
    if (!model.entities.length) throw new BadRequestException('Add and save at least one entity before generating');
    return { revision: model.revision, files: generateNodePrisma(model) };
  }

  async create(userId: string, projectId: string) {
    const { revision, ...snapshot } = await this.projects.dataModel(userId, projectId);
    if (!snapshot.entities.length) throw new BadRequestException('Add and save at least one entity before building');
    const build = await this.db.build.create({ data: { projectId, revision, snapshot: snapshot as never } });
    return { id: build.id, revision: build.revision, status: build.status };
  }

  async list(userId: string, projectId: string) {
    const project = await this.db.project.findFirst({
      where: { id: projectId, ownerId: userId },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('Project not found');
    return this.db.build.findMany({
      where: { projectId, project: { ownerId: userId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 25,
      select: { id: true, revision: true, status: true, error: true, createdAt: true, updatedAt: true },
    });
  }

  async status(userId: string, projectId: string, buildId: string) {
    const build = await this.db.build.findFirst({ where: { id: buildId, projectId, project: { ownerId: userId } },
      select: { id: true, revision: true, status: true, error: true, result: true } });
    if (!build) throw new NotFoundException('Build not found');
    const result = build.result as { files?: unknown; attempts?: unknown } | null;
    return { id: build.id, revision: build.revision, status: build.status,
      ...(build.error ? { error: build.error } : {}),
      ...(build.status === 'completed' && result && Array.isArray(result.files) ? { files: result.files, attempts: result.attempts ?? 1 } : {}) };
  }
}

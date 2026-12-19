import { BadRequestException, Injectable } from '@nestjs/common';
import { ProjectsService } from '../projects/projects.service';
import { generateNodePrisma } from '../generation/node-prisma.generator';

@Injectable()
export class BuildsService {
  constructor(private readonly projects: ProjectsService) {}

  // Generate source from the authorized saved revision. Execution belongs in an isolated worker.
  async preview(userId: string, projectId: string) {
    const model = await this.projects.dataModel(userId, projectId);
    if (!model.entities.length) throw new BadRequestException('Add and save at least one entity before generating');
    return { revision: model.revision, files: generateNodePrisma(model) };
  }
}

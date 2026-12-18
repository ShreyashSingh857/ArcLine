import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CreateProjectDto, SaveBlueprintDto, UpdateProjectDto } from './project.dto';
import { validateGraph } from './blueprint';

@Injectable()
export class ProjectsService {
  constructor(private readonly db: PrismaService) {}
  list(userId: string) {
    // The project list does not need to load potentially large Blueprint documents.
    return this.db.project.findMany({
      where: { ownerId: userId }, orderBy: { updatedAt: 'desc' },
      select: { id: true, name: true, description: true, revision: true, updatedAt: true },
    });
  }
  create(userId: string, dto: CreateProjectDto) {
    return this.db.project.create({ data: { ownerId: userId, name: dto.name, description: dto.description ?? '' } });
  }
  async get(userId: string, id: string) {
    const project = await this.db.project.findFirst({ where: { id, ownerId: userId } });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }
  async update(userId: string, id: string, dto: UpdateProjectDto) {
    const result = await this.db.project.updateMany({ where: { id, ownerId: userId }, data: dto });
    if (!result.count) throw new NotFoundException('Project not found');
    return this.get(userId, id);
  }
  async remove(userId: string, id: string) {
    const result = await this.db.project.deleteMany({ where: { id, ownerId: userId } });
    if (!result.count) throw new NotFoundException('Project not found');
    return { id };
  }
  async blueprint(userId: string, id: string) {
    const project = await this.get(userId, id);
    // The concurrency token is owned by the database column.
    return { ...project.blueprint as object, revision: project.revision };
  }
  async saveBlueprint(userId: string, id: string, dto: SaveBlueprintDto) {
    validateGraph(dto.nodes, dto.edges);
    const result = await this.db.project.updateMany({
      where: { id, ownerId: userId, revision: dto.revision },
      data: { blueprint: { nodes: dto.nodes as never[], edges: dto.edges as never[] }, revision: { increment: 1 } },
    });
    if (!result.count) {
      await this.get(userId, id);
      throw new ConflictException('Blueprint revision changed; reload before saving');
    }
    return { revision: dto.revision + 1, nodes: dto.nodes, edges: dto.edges };
  }
}

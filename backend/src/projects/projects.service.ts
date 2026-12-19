import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CreateProjectDto, SaveBlueprintDto, UpdateProjectDto } from './project.dto';
import { readBlueprint, writeBlueprint } from './blueprint';
import { readDataModel, validateDataModel } from './data-model';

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
  async dataModel(userId: string, id: string) {
    const project = await this.get(userId, id);
    return { ...readDataModel(project.dataModel), revision: project.dataModelRevision };
  }
  async saveDataModel(userId: string, id: string, input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid data model request');
    const { revision, ...body } = input as Record<string, unknown>;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
      throw new BadRequestException('Invalid data model revision');
    }
    const document = validateDataModel(body);
    const project = await this.get(userId, id);
    readDataModel(project.dataModel); // Never overwrite an unsupported stored format.
    const result = await this.db.project.updateMany({
      where: { id, ownerId: userId, dataModelRevision: revision },
      data: { dataModel: document as never, dataModelRevision: { increment: 1 } },
    });
    if (!result.count) {
      await this.get(userId, id);
      throw new ConflictException('Data model revision changed; reload before saving');
    }
    return { ...document, revision: revision + 1 };
  }
  async blueprint(userId: string, id: string) {
    const project = await this.get(userId, id);
    // The concurrency token is owned by the database column.
    return { ...readBlueprint(project.blueprint), revision: project.revision };
  }
  async saveBlueprint(userId: string, id: string, dto: SaveBlueprintDto) {
    const document = writeBlueprint(dto.nodes, dto.edges);
    const project = await this.get(userId, id);
    readBlueprint(project.blueprint); // Refuse to overwrite unsupported stored versions.
    const result = await this.db.project.updateMany({
      where: { id, ownerId: userId, revision: dto.revision },
      data: { blueprint: document as never, revision: { increment: 1 } },
    });
    if (!result.count) {
      await this.get(userId, id);
      throw new ConflictException('Blueprint revision changed; reload before saving');
    }
    return { ...document, revision: dto.revision + 1 };
  }
}

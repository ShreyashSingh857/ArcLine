import { ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ProjectsService } from './projects.service';

describe('project Blueprint storage', () => {
  const project = { findMany: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() };
  const service = new ProjectsService({ project } as never);
  beforeEach(() => jest.resetAllMocks());

  it('lists only project metadata for the owner', async () => {
    project.findMany.mockResolvedValue([]);
    await service.list('owner');
    expect(project.findMany).toHaveBeenCalledWith({
      where: { ownerId: 'owner' }, orderBy: { updatedAt: 'desc' },
      select: { id: true, name: true, description: true, revision: true, updatedAt: true },
    });
  });

  it('returns the database revision even if stored JSON contains a revision', async () => {
    project.findFirst.mockResolvedValue({ revision: 4, blueprint: { revision: 1, nodes: [], edges: [] } });
    expect(await service.blueprint('owner', 'project')).toEqual({ schemaVersion: 1, revision: 4, nodes: [], edges: [] });
    expect(project.findFirst).toHaveBeenCalledWith({ where: { id: 'project', ownerId: 'owner' } });
  });

  it('rejects stale saves without overwriting the document', async () => {
    project.updateMany.mockResolvedValue({ count: 0 });
    project.findFirst.mockResolvedValue({ id: 'project', blueprint: { nodes: [], edges: [] } });
    await expect(service.saveBlueprint('owner', 'project', { revision: 2, nodes: [], edges: [] }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(project.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'project', ownerId: 'owner', revision: 2 },
    }));
  });

  it('writes a versioned document while preserving existing graph identifiers', async () => {
    const nodes = [{ id: 'node', moduleVersionId: 'module', position: { x: 0, y: 0 }, config: {} }];
    project.findFirst.mockResolvedValue({ blueprint: { nodes, edges: [] } });
    project.updateMany.mockResolvedValue({ count: 1 });
    expect(await service.saveBlueprint('owner', 'project', { revision: 2, nodes, edges: [] }))
      .toEqual({ schemaVersion: 1, revision: 3, nodes, edges: [] });
    expect(project.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { blueprint: { schemaVersion: 1, nodes, edges: [] }, revision: { increment: 1 } },
    }));
  });

  it('refuses to overwrite a future document version', async () => {
    project.findFirst.mockResolvedValue({ blueprint: { schemaVersion: 2, nodes: [], edges: [] } });
    await expect(service.saveBlueprint('owner', 'project', { revision: 0, nodes: [], edges: [] }))
      .rejects.toBeInstanceOf(InternalServerErrorException);
    expect(project.updateMany).not.toHaveBeenCalled();
  });

  it('hides projects belonging to other users', async () => {
    project.findFirst.mockResolvedValue(null);
    await expect(service.blueprint('other', 'project')).rejects.toBeInstanceOf(NotFoundException);
  });
});

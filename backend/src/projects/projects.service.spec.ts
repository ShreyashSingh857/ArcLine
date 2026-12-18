import { ConflictException, NotFoundException } from '@nestjs/common';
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
    expect(await service.blueprint('owner', 'project')).toEqual({ revision: 4, nodes: [], edges: [] });
    expect(project.findFirst).toHaveBeenCalledWith({ where: { id: 'project', ownerId: 'owner' } });
  });

  it('rejects stale saves without overwriting the document', async () => {
    project.updateMany.mockResolvedValue({ count: 0 });
    project.findFirst.mockResolvedValue({ id: 'project' });
    await expect(service.saveBlueprint('owner', 'project', { revision: 2, nodes: [], edges: [] }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(project.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'project', ownerId: 'owner', revision: 2 },
    }));
  });

  it('hides projects belonging to other users', async () => {
    project.findFirst.mockResolvedValue(null);
    await expect(service.blueprint('other', 'project')).rejects.toBeInstanceOf(NotFoundException);
  });
});

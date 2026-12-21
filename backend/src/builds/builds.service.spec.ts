import { BuildsService } from './builds.service';
import { generateNodePrisma } from '../generation/node-prisma.generator';

jest.mock('../generation/node-prisma.generator', () => ({ generateNodePrisma: jest.fn() }));

describe('generation preview', () => {
  const projects = { dataModel: jest.fn() };
  const db = { project: { findFirst: jest.fn() }, build: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() } };
  const builds = new BuildsService(projects as never, db as never);
  beforeEach(() => jest.resetAllMocks());

  it('generates only from the requesting user’s saved project model', async () => {
    const model = { schemaVersion: 1, revision: 3, entities: [{ id: 'e' }], relationships: [] };
    projects.dataModel.mockResolvedValue(model);
    jest.mocked(generateNodePrisma).mockReturnValue([{ path: 'schema.prisma', content: 'schema' }]);
    expect(await builds.preview('user', 'project')).toEqual({ revision: 3, files: [{ path: 'schema.prisma', content: 'schema' }] });
    expect(projects.dataModel).toHaveBeenCalledWith('user', 'project');
    expect(generateNodePrisma).toHaveBeenCalledWith(model);
  });

  it('does not generate when project access fails', async () => {
    projects.dataModel.mockRejectedValue(new Error('not found'));
    await expect(builds.preview('other', 'project')).rejects.toThrow('not found');
    expect(generateNodePrisma).not.toHaveBeenCalled();
  });

  it('rejects an empty model before generation', async () => {
    projects.dataModel.mockResolvedValue({ schemaVersion: 1, revision: 0, entities: [], relationships: [] });
    await expect(builds.preview('user', 'project')).rejects.toThrow('at least one entity');
    expect(generateNodePrisma).not.toHaveBeenCalled();
  });

  it('queues an immutable authorized revision without including the revision in the snapshot', async () => {
    projects.dataModel.mockResolvedValue({ schemaVersion: 1, revision: 4, entities: [{ id: 'e' }], relationships: [] });
    db.build.create.mockResolvedValue({ id: 'b', revision: 4, status: 'pending' });
    expect(await builds.create('u', 'p')).toEqual({ id: 'b', revision: 4, status: 'pending' });
    expect(db.build.create).toHaveBeenCalledWith({ data: { projectId: 'p', revision: 4,
      snapshot: { schemaVersion: 1, entities: [{ id: 'e' }], relationships: [] } } });
  });

  it('lists bounded project history without source files or build snapshots', async () => {
    db.project.findFirst.mockResolvedValue({ id: 'p' });
    db.build.findMany.mockResolvedValue([{ id: 'recent', revision: 3, status: 'running' }]);
    expect(await builds.list('u', 'p')).toEqual([{ id: 'recent', revision: 3, status: 'running' }]);
    expect(db.project.findFirst).toHaveBeenCalledWith({ where: { id: 'p', ownerId: 'u' }, select: { id: true } });
    expect(db.build.findMany).toHaveBeenCalledWith({
      where: { projectId: 'p', project: { ownerId: 'u' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 25,
      select: { id: true, revision: true, status: true, error: true, createdAt: true, updatedAt: true },
    });
  });

  it('returns no history for a project the caller does not own', async () => {
    db.project.findFirst.mockResolvedValue(null);
    await expect(builds.list('other', 'p')).rejects.toThrow('Project not found');
    expect(db.build.findMany).not.toHaveBeenCalled();
  });

  it('scopes build status to the project owner', async () => {
    db.build.findFirst.mockResolvedValue(null);
    await expect(builds.status('other', 'p', 'b')).rejects.toThrow('Build not found');
    expect(db.build.findFirst).toHaveBeenCalledWith({ where: { id: 'b', projectId: 'p', project: { ownerId: 'other' } },
      select: { id: true, revision: true, status: true, error: true, result: true } });
  });
});

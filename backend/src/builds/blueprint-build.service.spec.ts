import { NotFoundException } from '@nestjs/common';
import { BlueprintBuildService } from './blueprint-build.service';
import { emptyDataModel } from '../projects/data-model';

const manifest = { schemaVersion: 1 as const, kind: 'function' as const, id: 'constant', name: 'Constant',
  version: '1.0.0', runtime: 'node', type: 'utility', entrypoint: 'src/index.mjs',
  provides: [{ id: 'value', contractId: 'example.value', version: '1.0.0', binding: 'in-process', features: {} }], requires: [] };

describe('build from saved Blueprint', () => {
  it('resolves pinned versions directly without a Composition Lab document', async () => {
    const db = { project: { findFirst: jest.fn().mockResolvedValue({ revision: 3, dataModelRevision: 0, dataModel: emptyDataModel(),
      blueprint: { nodes: [{ id: 'node', moduleVersionId: 'version', config: {}, position: { x: 0, y: 0 } }], edges: [] } }) },
      build: { create: jest.fn().mockResolvedValue({ id: 'build', revision: 3, status: 'pending' }) } };
    const hub = { visibleVersions: jest.fn().mockResolvedValue(new Map([['version', 'module']])),
      resolveVersion: jest.fn().mockResolvedValue({ manifest, files: [{ path: 'src/index.mjs', content: 'export const createModule = () => ({ports:{value:42}});' }] }) };
    const service = new BlueprintBuildService(db as never, hub as never);
    expect(await service.create('owner', 'project', {}, 'Bearer token')).toEqual({ id: 'build', revision: 3, status: 'pending' });
    expect(db.project.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'project', ownerId: 'owner' } }));
    expect(hub.resolveVersion).toHaveBeenCalledWith('version', 'Bearer token', expect.any(Map));
    expect(db.build.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ revision: 3, snapshot: expect.objectContaining({ kind: 'module-assembly-v1' }) }),
    }));
  });

  it('rejects a missing project before accessing the Hub', async () => {
    const db = { project: { findFirst: jest.fn().mockResolvedValue(null) } };
    const hub = { visibleVersions: jest.fn() };
    const service = new BlueprintBuildService(db as never, hub as never);
    await expect(service.create('other', 'project', {}, 'Bearer token')).rejects.toThrow(NotFoundException);
    expect(hub.visibleVersions).not.toHaveBeenCalled();
  });
});

import { BadRequestException, ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { CompositionService } from './composition.service';
import { parseComposition } from './format';
import { exampleComposition } from './seed';

describe('composition draft storage', () => {
  const project = { findFirst: jest.fn(), updateMany: jest.fn() };
  const service = new CompositionService({ project } as never);
  beforeEach(() => { jest.resetAllMocks(); project.findFirst.mockResolvedValue({
    composition: { schemaVersion: 1, contracts: [], drivers: [], modules: [], blueprints: [] }, compositionRevision: 0,
  }); });

  it('offers editable abstract examples without writing them', async () => {
    expect(await service.get('owner', 'project')).toEqual(exampleComposition());
    expect(project.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'project', ownerId: 'owner' } }));
    expect(project.updateMany).not.toHaveBeenCalled();
  });
  it('saves with an owner and revision check', async () => {
    project.updateMany.mockResolvedValue({ count: 1 });
    expect((await service.save('owner', 'project', exampleComposition())).revision).toBe(1);
    expect(project.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'project', ownerId: 'owner', compositionRevision: 0 } }));
    project.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.save('owner', 'project', exampleComposition())).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects malformed input, foreign projects and future stored versions', async () => {
    expect(() => parseComposition({ ...exampleComposition(), modules: [null] })).toThrow();
    await expect(service.validate('owner', 'project', { blueprintId: 'storefront', document: {} })).rejects.toBeInstanceOf(BadRequestException);
    project.findFirst.mockResolvedValueOnce(null);
    await expect(service.get('other', 'project')).rejects.toBeInstanceOf(NotFoundException);
    project.findFirst.mockResolvedValue({ composition: { schemaVersion: 2 }, compositionRevision: 1 });
    await expect(service.save('owner', 'project', exampleComposition())).rejects.toBeInstanceOf(InternalServerErrorException);
  });
  it('previews unsaved drafts without persisting or executing them', async () => {
    const result = await service.validate('owner', 'project', { blueprintId: 'identity-demo', document: exampleComposition() });
    expect(result.valid).toBe(true);
    expect(project.updateMany).not.toHaveBeenCalled();
  });
});

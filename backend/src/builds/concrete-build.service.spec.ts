import { ConcreteBuildService } from './concrete-build.service';
import { ecommerceComposition } from '../composition/ecommerce-profile';
describe('concrete ecommerce build', () => {
  const db = { project: { findFirst: jest.fn() }, build: { create: jest.fn() } };
  const service = new ConcreteBuildService(db as never);
  beforeEach(() => jest.resetAllMocks());
  it('queues only an owned saved supported graph', async () => {
    db.project.findFirst.mockResolvedValue({ composition: ecommerceComposition(), compositionRevision: 1 });
    db.build.create.mockResolvedValue({ id: 'build', revision: 1, status: 'pending' });
    expect(await service.create('owner', 'project', { blueprintId: 'storefront' })).toEqual({ id: 'build', revision: 1, status: 'pending' });
    expect(db.project.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'project', ownerId: 'owner' } }));
    expect(db.build.create).toHaveBeenCalledWith({ data: expect.objectContaining({ snapshot: expect.objectContaining({ kind: 'ecommerce-node-v1' }) }) });
  });
  it('rejects missing access and invalid graphs', async () => {
    await expect(service.create('other', 'project', { blueprintId: 'storefront' })).rejects.toThrow('Project not found');
    db.project.findFirst.mockResolvedValue({ composition: ecommerceComposition(), compositionRevision: 1 });
    await expect(service.create('owner', 'project', { blueprintId: 'missing' })).rejects.toThrow('supported ecommerce');
    expect(db.build.create).not.toHaveBeenCalled();
  });
});

import { NotFoundException } from '@nestjs/common';
import { ModulesService } from './modules.service';

describe('module access', () => {
  const findFirst = jest.fn();
  const storage = { get: jest.fn() };
  const service = new ModulesService({ module: { findFirst } } as never, storage as never);
  beforeEach(() => jest.clearAllMocks());
  it('scopes lookups to public modules or the owner', async () => {
    findFirst.mockResolvedValue({ id: 'm' });
    await service.get('alice', 'm');
    expect(findFirst).toHaveBeenCalledWith({ where: { id: 'm', OR: [{ visibility: 'public' }, { ownerId: 'alice' }] } });
  });
  it('denies private source access before contacting storage', async () => {
    findFirst.mockResolvedValue(null);
    await expect(service.source('other', 'private')).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.get).not.toHaveBeenCalled();
  });
  it('enforces the same visibility for file lists and file previews', async () => {
    findFirst.mockResolvedValue(null);
    await expect(service.browse('other', 'private')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.browse('other', 'private', 'src/index.mjs')).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.get).not.toHaveBeenCalled();
  });
});

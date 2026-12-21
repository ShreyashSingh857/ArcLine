import { BadRequestException } from '@nestjs/common';
import { generateBuildFiles } from './build-files';

describe('local build files', () => {
  it('includes the generated migration with the exported source', async () => {
    const migrate = jest.fn(async (_schema: string) => 'CREATE TABLE example;');
    const files = await generateBuildFiles({ schemaVersion: 1, entities: [
      { id: 'product', name: 'Product', fields: [], operations: [], authEnabled: true, access: {} }
    ], relationships: [] }, migrate);
    expect(migrate).toHaveBeenCalledWith(expect.stringContaining('model Product'));
    expect(files).toContainEqual({ path: 'prisma/migrations/0001_init/migration.sql', content: 'CREATE TABLE example;' });
  });
  it('rejects invalid snapshots before invoking Docker', async () => {
    const migrate = jest.fn();
    await expect(generateBuildFiles({ schemaVersion: 2 }, migrate)).rejects.toBeInstanceOf(BadRequestException);
    expect(migrate).not.toHaveBeenCalled();
  });
  it('propagates migration failure', async () => {
    const migrate = jest.fn(async () => { throw new Error('runner unavailable'); });
    await expect(generateBuildFiles({ schemaVersion: 1, entities: [
      { id: 'product', name: 'Product', fields: [] }
    ], relationships: [] }, migrate)).rejects.toThrow('runner unavailable');
  });
});

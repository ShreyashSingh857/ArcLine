import { generateNodePrisma, GeneratedFile } from '../generation/node-prisma.generator';
import { validateDataModel } from '../projects/data-model';
import { initialMigration } from './docker-runner';

export async function generateBuildFiles(snapshot: unknown, migrate: typeof initialMigration = initialMigration): Promise<GeneratedFile[]> {
  const definition = validateDataModel(snapshot);
  const files = generateNodePrisma(definition);
  const schema = files.find(file => file.path === 'prisma/schema.prisma');
  if (!schema) throw new Error('Generated schema missing');
  const sql = await migrate(schema.content);
  return [...files, { path: 'prisma/migrations/0001_init/migration.sql', content: sql },
    { path: 'prisma/migrations/migration_lock.toml', content: 'provider = "postgresql"\n' }];
}

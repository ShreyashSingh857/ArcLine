import type { DataModel } from './data-model.ts';

export type PostgresSchemaSelection =
  | { kind: 'saved-model'; revision: number }
  | { kind: 'custom-sql'; fileName: string; sql: string };

export type PostgresConnectionMode = 'default' | 'pool' | 'direct';

export const maxSchemaFileBytes = 8 * 1024;

export function postgresConfig(config: Record<string, unknown>): Record<string, unknown> {
  const value = config.postgres;
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function postgresSchema(value: unknown): PostgresSchemaSelection | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const schema = value as Record<string, unknown>;
  if (schema.kind === 'saved-model' && typeof schema.revision === 'number' &&
      Number.isSafeInteger(schema.revision) && schema.revision > 0) {
    return { kind: 'saved-model', revision: schema.revision };
  }
  if (schema.kind === 'custom-sql' && typeof schema.fileName === 'string' && typeof schema.sql === 'string') {
    return { kind: 'custom-sql', fileName: schema.fileName, sql: schema.sql };
  }
  return undefined;
}

export function savedPostgresSchema(model: DataModel | null): { revision: number; entityCount: number } | null {
  if (!model || model.revision < 1 || model.entities.length < 1) return null;
  return { revision: model.revision, entityCount: model.entities.length };
}

export function customPostgresSchema(fileName: string, bytes: Uint8Array): PostgresSchemaSelection {
  if (!/\.sql$/i.test(fileName) || fileName.length > 120) throw new Error('Choose a .sql file with a name up to 120 characters.');
  if (bytes.byteLength > maxSchemaFileBytes) throw new Error('Choose a SQL file up to 8 KB.');
  let sql: string;
  try {
    sql = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Choose a SQL file saved as UTF-8 text.');
  }
  if (!sql.trim() || /\x00/.test(sql)) throw new Error('Choose a SQL file that contains plain text.');
  return { kind: 'custom-sql', fileName, sql };
}

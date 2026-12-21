import { deepEqual, equal, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { newEntity, type DataModel } from '../lib/data-model.ts';
import { customPostgresSchema, maxSchemaFileBytes, postgresConfig, postgresSchema, savedPostgresSchema } from '../lib/postgres-node-settings.ts';

test('offers a schema only when the project has a saved model with entities', () => {
  const model: DataModel = { schemaVersion: 1, revision: 0, entities: [newEntity('product', 'Product')], relationships: [] };
  equal(savedPostgresSchema(null), null);
  equal(savedPostgresSchema(model), null);
  equal(savedPostgresSchema({ ...model, revision: 1, entities: [] }), null);
  deepEqual(savedPostgresSchema({ ...model, revision: 8 }), { revision: 8, entityCount: 1 });
});

test('reads saved schema revisions and safely handles old or invalid settings', () => {
  deepEqual(postgresConfig({ custom: 5 }), {});
  deepEqual(postgresConfig({ postgres: ['invalid'] }), {});
  const expected = { kind: 'saved-model', revision: 3 };
  deepEqual(postgresSchema(postgresConfig({ postgres: { schema: expected } }).schema), expected);
  equal(postgresSchema({ kind: 'saved-model', revision: 0 }), undefined);
  equal(postgresSchema({ kind: 'saved-model', revision: 1.5 }), undefined);
  equal(postgresSchema({ kind: 'custom-sql', fileName: 'schema.sql' }), undefined);
});

test('attaches UTF-8 SQL as text and rejects malformed or oversized files', () => {
  const encode = (text: string) => new TextEncoder().encode(text);
  const sql = 'CREATE TABLE products (name text);';
  const expected = { kind: 'custom-sql', fileName: 'Products.SQL', sql };
  deepEqual(customPostgresSchema('Products.SQL', encode(sql)), expected);
  deepEqual(postgresSchema(expected), expected);
  throws(() => customPostgresSchema('products.zip', encode(sql)), /\.sql file/);
  throws(() => customPostgresSchema('products.sql', encode(' ')), /plain text/);
  throws(() => customPostgresSchema('products.sql', encode('sql\u0000')), /plain text/);
  throws(() => customPostgresSchema('products.sql', Uint8Array.from([255])), /UTF-8/);
  throws(() => customPostgresSchema('products.sql', new Uint8Array(maxSchemaFileBytes + 1)), /8 KB/);
});

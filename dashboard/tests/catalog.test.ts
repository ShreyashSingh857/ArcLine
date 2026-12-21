import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCatalog, latestCatalog, moduleCategory, moduleOrigin, type ModuleManifest } from '../lib/catalog.ts';

const modules = [
  { id: 'demo-db-mysql', name: 'MySQL database', version: '1', versionId: 'db' },
  { id: 'demo-api-graphql', name: 'GraphQL API', version: '1', versionId: 'api' },
  { id: 'demo-ui-dashboard', name: 'Dashboard shell', version: '1', versionId: 'ui' },
  { id: 'demo-security-roles', name: 'Role permissions', version: '1', versionId: 'auth' },
];

test('classifies catalog metadata and filters by category and search', () => {
  assert.deepEqual(modules.map(moduleCategory), ['Database', 'Backend', 'Interface', 'Security']);
  assert.deepEqual(filterCatalog(modules, 'mysql', 'Database'), [modules[0]]);
  assert.deepEqual(filterCatalog(modules, 'mysql', 'Backend'), []);
  assert.deepEqual(filterCatalog(modules, 'GRAPHQL', ''), [modules[1]]);
});

const catalogManifest: ModuleManifest = {
  schemaVersion: 1, id: 'commerce.catalog', name: 'Catalog', type: 'service', version: '1.0.9',
  runtime: 'node', entrypoint: 'src/index.mjs',
  provides: [{ id: 'products', contractId: 'commerce.catalog', version: '1.0.0', binding: 'in-process', features: {} }],
  requires: [{ id: 'store', contractId: 'sql.postgres', version: '1.0.0', binding: 'postgres-pool', features: {} }],
};
const upload = { id: 'a', name: 'PostgreSQL product API', version: '1.0.9', versionId: 'a1', ownerId: 'alice', manifest: catalogManifest };

test('keeps the newest version per publisher and manifest ID', () => {
  const newer = { ...upload, id: 'b', version: '1.0.10', versionId: 'b1', manifest: { ...catalogManifest, version: '1.0.10' } };
  const otherPublisher = { ...upload, id: 'c', ownerId: 'bob', versionId: 'c1' };
  assert.deepEqual(latestCatalog([upload, newer, otherPublisher]), [newer, otherPublisher]);
});

test('distinguishes uploads, examples, local fixtures and older listings', () => {
  const example = { ...modules[0], isDemo: true };
  const fixture = { ...modules[1], isFixture: true };
  assert.deepEqual([upload, example, fixture, modules[2]].map(moduleOrigin), ['upload', 'example', 'fixture', 'legacy']);
  assert.deepEqual(filterCatalog([upload, example, fixture], '', '', 'example'), [example]);
});

test('uses the declared module type and searches provided and required contracts', () => {
  assert.equal(moduleCategory(upload), 'Backend');
  assert.equal(moduleCategory({ ...upload, manifest: { ...catalogManifest, type: 'constructor' } }), 'Other');
  assert.deepEqual(filterCatalog([upload, ...modules], 'commerce.catalog', 'Backend'), [upload]);
  assert.deepEqual(filterCatalog([upload, ...modules], 'SQL.POSTGRES', '', 'upload'), [upload]);
});

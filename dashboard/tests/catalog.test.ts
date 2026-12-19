import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCatalog, moduleCategory } from '../lib/catalog.ts';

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

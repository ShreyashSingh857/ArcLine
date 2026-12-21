import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCatalog, latestCatalog, moduleCategory } from '../lib/catalog.ts';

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

test('keeps the newest version per manifest while preserving unrelated modules', () => {
  const older = {id:'a',name:'Catalog',version:'1.0.9',versionId:'a1',manifest:{id:'catalog'}};
  const newer = {id:'b',name:'Catalog',version:'1.0.10',versionId:'b1',manifest:{id:'catalog'}};
  const other = {id:'c',name:'Orders',version:'1.0.0',versionId:'c1',manifest:{id:'orders'}};
  assert.deepEqual(latestCatalog([older, newer, other]), [newer, other]);
});

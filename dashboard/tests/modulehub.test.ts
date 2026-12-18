import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterModules, type HubModule } from '../lib/modulehub-api.ts';

const modules: HubModule[] = [
  { id: '1', name: 'REST API', description: 'HTTP endpoints', versionId: 'v1', version: '1.0.0', visibility: 'public', ownerId: 'u', isDemo: true },
  { id: '2', name: 'Database', description: 'PostgreSQL', versionId: 'v2', version: '1.0.0', visibility: 'private', ownerId: 'u', isDemo: false },
];
test('catalog search is case insensitive and combines with visibility', () => {
  assert.equal(filterModules(modules, '  http ', '').length, 1);
  assert.equal(filterModules(modules, '', 'private')[0].id, '2');
  assert.equal(filterModules(modules, 'http', 'private').length, 0);
});

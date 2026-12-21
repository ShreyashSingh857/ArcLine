import test from 'node:test';
import assert from 'node:assert/strict';
import { fitsNodeRole, labelNodes, nodeRole, nodeRoles, roleVersionId, type NodeRole } from '../lib/node-roles.ts';
import type { CatalogModule } from '../lib/catalog.ts';

const pg = { id: 'database', contractId: 'sql.postgres', version: '1.0.0', binding: 'postgres-pool', features: {} };
function module(type: string, provides: typeof pg[] = [], requires: typeof pg[] = []): CatalogModule {
  return { id: type, name: 'Implementation', version: '1.0.0', versionId: type + '-1',
    manifest: { schemaVersion: 1, id: type, name: 'Implementation', version: '1.0.0',
      runtime: 'node', type, entrypoint: 'src/index.mjs', provides, requires } };
}

test('all role types preserve their identity when a package version is selected', () => {
  for (const role of Object.keys(nodeRoles) as NodeRole[]) {
    assert.equal(nodeRole({ config: {}, moduleVersionId: roleVersionId(role) }), role);
    assert.equal(nodeRole({ config: { arclineNode: { role } }, moduleVersionId: 'known-package-version' }), role);
  }
  assert.equal(nodeRole({ config: {}, moduleVersionId: 'existing-module-version' }), undefined);
});

test('category options use published declarations and distinguish a PostgreSQL provider from a connector', () => {
  assert.equal(fitsNodeRole(module('service.http'), 'backend'), true);
  assert.equal(fitsNodeRole(module('ui.web'), 'dashboard'), true);
  assert.equal(fitsNodeRole(module('infrastructure.queue'), 'infrastructure'), true);
  assert.equal(fitsNodeRole(module('database.relational', [pg]), 'postgresql'), true);
  assert.equal(fitsNodeRole(module('integration.connector', [pg], [pg]), 'postgresql-connector'), true);
  assert.equal(fitsNodeRole(module('service.http', [], [pg]), 'postgresql-connector'), false);
  assert.equal(fitsNodeRole({ ...module('ui.web'), isDemo: true }, 'dashboard'), false);
});

test('canvas labels avoid IDs, distinguish duplicate names and preserve explicit names', () => {
  const legacy = module('service.http');
  const node = (id: string, versionId: string, config: Record<string, unknown> = {}) =>
    ({ id, moduleVersionId: versionId, config, position: { x: 0, y: 0 } });
  assert.deepEqual([...labelNodes([
    node('1', roleVersionId('dashboard')), node('2', roleVersionId('dashboard')),
    node('3', legacy.versionId), node('4', 'unknown'),
    node('5', roleVersionId('postgresql'), { arclineNode: { name: 'Inventory database' } }),
    node('6', roleVersionId('dashboard'), { arclineNode: { name: 'Dashboard (1)' } }),
  ], [legacy]).values()], ['Dashboard (2)', 'Dashboard (3)', 'Implementation', 'Unavailable module', 'Inventory database', 'Dashboard (1)']);
});

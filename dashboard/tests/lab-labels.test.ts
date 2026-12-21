import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableBuildVersions, labNodeNames, labPortName, readableDiagnostic } from '../lib/lab-labels.ts';
import type { CatalogModule } from '../lib/catalog.ts';
import type { AbstractModule } from '../lib/composition.ts';

const reference = 'id-8d3a91cd-d532-4e0e-87cc-0eca66bf2d7f';
const position = { x: 0, y: 0 };
const profile: AbstractModule = {
  id: 'inventory', name: 'Inventory', type: 'service', runtime: 'node', version: '1.0.0', provides: [], requires: [],
};

test('names canvas nodes by their saved labels and drafts by their profiles', () => {
  const names = labNodeNames({ nodes: [
    { id: reference, moduleId: 'unmapped', position },
    { id: 'two', moduleId: profile.id, position },
    { id: 'three', moduleId: profile.id, position },
    { id: 'four', moduleId: 'unknown', position },
    { id: 'five', moduleId: 'unknown', position },
  ] }, [profile], new Map([[reference, 'Inventory (2)'], ['five', 'My dashboard']]));

  assert.deepEqual([...names.values()], ['Inventory (2)', 'Inventory', 'Inventory (3)', 'Unassigned module', 'My dashboard']);
});

test('keeps opaque references out of visible diagnostics and port labels', () => {
  const port = {
    id: reference, contractId: 'postgres', version: '1.0.0', binding: 'postgres-wire', features: {},
  };
  const contract = {
    id: 'postgres', name: 'PostgreSQL connection', version: '1.0.0', bindings: [port.binding], features: {}, requiresDriver: false,
  };
  assert.equal(labPortName(port, [contract]), 'PostgreSQL connection · postgres-wire');
  assert.equal(labPortName({ ...port, id: 'database' }, [contract]), 'database · PostgreSQL connection');
  assert.equal(readableDiagnostic('Connect required port ' + reference + '.'), 'Connect required port the referenced item.');
});

test('honors the exact pinned upload even when publishers share a profile and version', () => {
  const manifest = { ...profile, schemaVersion: 1 as const, entrypoint: 'index.js' };
  const first: CatalogModule = { id: 'first', name: 'Inventory', version: '1.0.0', versionId: 'first-pin', manifest };
  const second: CatalogModule = { ...first, id: 'second', versionId: 'second-pin' };
  assert.deepEqual(availableBuildVersions([first, second], profile.id, profile.version, second.versionId), [second]);
  assert.deepEqual(availableBuildVersions([first], profile.id, profile.version, second.versionId), []);
  assert.deepEqual(availableBuildVersions([first, second], profile.id, profile.version), [first, second]);
});

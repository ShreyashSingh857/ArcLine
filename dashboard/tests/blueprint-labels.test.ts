import test from 'node:test';
import assert from 'node:assert/strict';
import { labelNodes, nodeSettings } from '../lib/blueprint-labels.ts';

test('labels use published names and distinguish duplicates without exposing IDs', () => {
  const node = (id: string, moduleVersionId: string, config: Record<string, unknown> = {}) =>
    ({ id, moduleVersionId, config, position: { x: 0, y: 0 } });
  const labels = labelNodes([node('1', 'v'), node('2', 'v'), node('3', 'missing'),
    node('4', 'v', { arclineNode: { name: 'Worker (1)' } })],
  [{ id: 'm', name: 'Worker', version: '1.0.0', versionId: 'v' }]);
  assert.deepEqual([...labels.values()], ['Worker (2)', 'Worker (3)', 'Unavailable module', 'Worker (1)']);
  assert.equal(nodeSettings({ arclineNode: null }).name, undefined);
});

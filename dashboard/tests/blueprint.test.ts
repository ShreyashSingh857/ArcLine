import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBlueprint, removeNode, findOpenPosition } from '../lib/blueprint.ts';

test('removing a module also removes its connections', () => {
  const node = (id: string) => ({ id, moduleVersionId: id, position: { x: 0, y: 0 }, config: {} });
  const document = { revision: 1, nodes: [node('a'), node('b')], edges: [{ id: 'e', source: 'a', target: 'b' }] };
  assert.equal(validateBlueprint(document.nodes, document.edges).length, 0);
  assert.deepEqual(removeNode(document, 'a').edges, []);
});
test('reject dangling and self connections', () => {
  assert.equal(validateBlueprint([], [{ id: 'e', source: 'a', target: 'a' }]).length, 2);
});

test('places new modules away from occupied positions', () => {
  const origin = { x: 0, y: 0 };
  assert.deepEqual(findOpenPosition(origin, []), origin);
  const next = findOpenPosition(origin, [{ position: origin }]);
  assert.notDeepEqual(next, origin);
  assert.ok(Math.abs(next.x) >= 220 || Math.abs(next.y) >= 100);
});

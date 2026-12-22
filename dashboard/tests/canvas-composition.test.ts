
import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCanvas } from '../lib/canvas-composition.ts';
import type { LabDocument } from '../lib/composition.ts';

const position = { x: 10, y: 20 };
const port = { id: 'sql', contractId: 'sql', binding: 'wire', version: '1', features: {} };
const base = { name: 'Module', runtime: 'node', type: 'service', version: '1' };
const doc: LabDocument = { revision: 1, schemaVersion: 1, contracts: [], drivers: [], blueprints: [],
  modules: [{ ...base, id: 'database', provides: [port], requires: [] },
    { ...base, id: 'backend', provides: [], requires: [port] }] };
const canvas = { name: 'Shop', revision: 1, nodes: [
  { id: 'db', position, moduleVersionId: 'dev-postgres-1', config: { private: 'omit' } },
  { id: 'api', position, moduleVersionId: 'dev-rest-api-1', config: {} }],
  edges: [{ id: 'edge', source: 'db', target: 'api' }] };

test('projects saved nodes and unique port matches without copying config', () => {
  const graph = projectCanvas(canvas, doc);
  assert.equal(graph.name, 'Shop');
  assert.equal(graph.edges[0].sourcePort, 'sql');
  assert.equal(graph.edges[0].targetPort, 'sql');
  assert.ok(!JSON.stringify(graph).includes('private'));
  const next = projectCanvas({ ...canvas, name: 'New', edges: [] }, { ...doc, blueprints: [graph] });
  assert.equal(next.name, 'New');
  assert.deepEqual(next.edges, []);
});

test('unknown catalog entries require explicit mapping', () => {
  const custom = { ...canvas, nodes: [{ ...canvas.nodes[0], moduleVersionId: 'custom' }], edges: [] };
  const graph = projectCanvas(custom, doc);
  assert.equal(graph.nodes[0].moduleId, 'unmapped');
  graph.nodes[0].moduleId = 'database';
  assert.equal(projectCanvas(custom, { ...doc, blueprints: [graph] }).nodes[0].moduleId, 'database');
});

test('uses the saved port pair over legacy composition mappings', () => {
  const previous = projectCanvas(canvas, doc);
  previous.edges[0].driverId = 'old-driver';
  const edge = { ...canvas.edges[0], sourcePort: 'chosen', targetPort: 'input' };
  const projected = projectCanvas({ ...canvas, edges: [edge] }, { ...doc, blueprints: [previous] });
  assert.deepEqual(projected.edges[0], edge);
});

test('uses ModuleHub demo version IDs and preserves selected drivers', () => {
  const demo = { ...canvas, nodes: canvas.nodes.map((n, i) => ({
    ...n, moduleVersionId: i ? 'demo-rest-api-v1' : 'demo-postgresql-v1',
  })) };
  const graph = projectCanvas(demo, doc);
  assert.deepEqual(graph.nodes.map(n => n.moduleId), ['database', 'backend']);
  graph.edges[0].driverId = 'driver';
  assert.equal(projectCanvas(demo, { ...doc, blueprints: [graph] }).edges[0].driverId, 'driver');
});

test('suggests a unique direct pairing and leaves incompatible bindings unmapped', () => {
  const provider = { ...doc.modules[0], provides: [
    { ...port, id: 'list', features: { shape: 'items' } },
    { ...port, id: 'legacy', features: { shape: 'rows' } },
  ] };
  const consumer = { ...doc.modules[1], requires: [{ ...port, features: { shape: 'items' } }] };
  const project = (requires: typeof consumer.requires) => projectCanvas(canvas, {
    ...doc, modules: [provider, { ...consumer, requires }],
  }).edges[0];
  assert.equal(project(consumer.requires).sourcePort, 'list');
  assert.equal(project([{ ...consumer.requires[0], binding: 'pool' }]).sourcePort, 'unmapped');
  assert.equal(project([{ ...consumer.requires[0], version: '2' }]).sourcePort, 'unmapped');
  assert.equal(project([{ ...consumer.requires[0], features: { shape: 'array' } }]).sourcePort, 'unmapped');
});

test('maps a pinned package to its exact imported profile and drops stale manual mappings', () => {
  const database = doc.modules[0];
  const item = { id: 'hub-db', name: database.name, version: database.version, versionId: 'hub-db-version',
    manifest: { ...database, schemaVersion: 1 as const, entrypoint: 'src/index.mjs' } };
  const pinned = { ...canvas, nodes: [{ ...canvas.nodes[0], moduleVersionId: item.versionId,
    config: { arclineNode: { role: 'postgresql' } } }, canvas.nodes[1]] };
  const graph = projectCanvas(pinned, doc, [item]);
  assert.equal(graph.nodes[0].moduleId, 'database');
  const changed = { ...item, manifest: { ...item.manifest, version: '2' } };
  const withSavedGraph = { ...doc, blueprints: [graph] };
  assert.equal(projectCanvas(pinned, withSavedGraph, [changed]).nodes[0].moduleId, 'unmapped');
  assert.equal(projectCanvas(pinned, withSavedGraph, []).nodes[0].moduleId, 'unmapped');
});

test('an unconfigured category node can retain a manual profile for design checks', () => {
  const draft = { ...canvas, nodes: [{ ...canvas.nodes[0], moduleVersionId: 'arcline.role.postgresql',
    config: { arclineNode: { role: 'postgresql' } } }], edges: [] };
  const graph = projectCanvas(draft, doc);
  assert.equal(graph.nodes[0].moduleId, 'unmapped');
  graph.nodes[0].moduleId = 'database';
  assert.equal(projectCanvas(draft, { ...doc, blueprints: [graph] }).nodes[0].moduleId, 'database');
});

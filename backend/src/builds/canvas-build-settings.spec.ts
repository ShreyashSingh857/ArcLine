import { applyPostgresSettings, canvasBuildSettings } from './canvas-build-settings';
import type { CompositionBlueprint } from '../composition/types';

const graph: CompositionBlueprint = { id: 'arcline.saved-canvas', name: 'Store',
  nodes: [{ id: 'db', moduleId: 'database', position: { x: 0, y: 0 } }], edges: [] };
const selections = { db: { moduleId: 'postgres-implementation', versionId: 'v1' } };
const postgresManifests = new Map([['db', { provides: [
  { id: 'pool', contractId: 'sql.postgres', version: '1.0.0', binding: 'postgres-pool', features: {} },
], requires: [] }]]);
const canvas = (postgres: Record<string, unknown> = {}, versionId = 'v1') => ({ edges: [],
  nodes: [{ id: 'db', moduleVersionId: versionId, config: { postgres } }] });

describe('saved canvas build settings', () => {
  it('recognizes PostgreSQL from the published contract on a new Blueprint node', () => {
    const saved = { nodes: [{ id: 'db', moduleVersionId: 'v1', config: {
      postgres: { connectionMode: 'pool', schema: { kind: 'saved-model', revision: 4 } },
    } }], edges: [] };
    const settings = canvasBuildSettings(graph, saved, selections, 4,
      postgresManifests);
    expect(settings.useProjectSchema).toBe(true);
    expect(settings.postgres.get('db')?.mode).toBe('pool');
  });
  it('uses a matching saved schema revision and rejects stale revisions', () => {
    const saved = canvas({ schema: { kind: 'saved-model', revision: 4 }, connectionMode: 'pool' });
    const settings = canvasBuildSettings(graph, saved, selections, 4, postgresManifests);
    expect(settings.useProjectSchema).toBe(true);
    expect(settings.postgres.get('db')?.mode).toBe('pool');
    expect(() => canvasBuildSettings(graph, saved, selections, 5, postgresManifests)).toThrow('Re-select the current saved data model');
  });

  it('builds an unattached database without the project schema and rejects SQL drafts', () => {
    expect(canvasBuildSettings(graph, canvas(), selections, 4, postgresManifests).useProjectSchema).toBe(false);
    expect(() => canvasBuildSettings(graph, canvas({ schema: { kind: 'custom-sql', sql: 'example' } }), selections, 4, postgresManifests))
      .toThrow('Custom SQL is a draft');
  });

  it('prevents package substitution and building stale or unimplemented canvas nodes', () => {
    expect(() => canvasBuildSettings(graph, canvas({}, 'v2'), selections, 0, postgresManifests)).toThrow('version saved');
    expect(() => canvasBuildSettings(graph, canvas({}, 'arcline.role.postgresql'), selections, 0)).toThrow('Choose a ModuleHub implementation');
    expect(() => canvasBuildSettings({ ...graph, nodes: [] }, canvas(), selections, 0, postgresManifests)).toThrow('Save the current Blueprint');
  });

  it('rejects replacing persisted ports or pins on a canvas with explicit bindings', () => {
    const edge = { id: 'link', source: 'db', target: 'api', sourcePort: 'sql', targetPort: 'pool' };
    const linked = { ...graph, nodes: [...graph.nodes, { ...graph.nodes[0], id: 'api' }], edges: [edge] };
    const saved = { nodes: [{ id: 'db', moduleVersionId: 'v1' }, { id: 'api', moduleVersionId: 'api1' }], edges: [edge] };
    const pins = { ...selections, api: { moduleId: 'rest', versionId: 'api1' } };
    expect(canvasBuildSettings(linked, saved, pins, 0).useProjectSchema).toBe(true);
    expect(() => canvasBuildSettings({ ...linked, edges: [{ ...edge, targetPort: 'other' }] }, saved, pins, 0))
      .toThrow('Save the current Blueprint');
    expect(() => canvasBuildSettings(linked, saved, { ...pins, api: { ...pins.api, versionId: 'api2' } }, 0))
      .toThrow('version saved');
  });

  it('requires a binding that supports the selected connection mode and preserves example builds', () => {
    const port = { id: 'postgres', contractId: 'sql.postgres', version: '1.0.0', binding: 'postgres-pool', features: {} };
    const module = { nodeId: 'db', files: [],
      manifest: { entrypoint: 'src/index.mjs', provides: [port], requires: [] } };
    expect(() => applyPostgresSettings(module, { mode: 'direct', database: true, config: {} })).toThrow('connection mode');
    expect(applyPostgresSettings(module, { mode: 'pool', database: true, config: { connectionMode: 'pool' } }).config)
      .toEqual({ postgres: { connectionMode: 'pool' } });
    expect(canvasBuildSettings({ ...graph, id: 'storefront' }, null, selections, 0).useProjectSchema).toBe(true);
  });
});

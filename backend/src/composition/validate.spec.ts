import { exampleComposition } from './seed';
import { validateComposition } from './validate';

describe('metadata composition preview', () => {
  it('validates independent drafts and produces a deterministic handoff', () => {
    const doc = exampleComposition();
    const result = validateComposition(doc, 'storefront');
    expect(result.valid).toBe(true);
    expect(result.plan?.stage).toBe('metadata-preview');
    expect(result.plan?.nodeOrder.indexOf('db')).toBeLessThan(result.plan!.nodeOrder.indexOf('api'));
    expect(result.plan?.connections).toContainEqual({ edgeId: 'db-api', status: 'driver', driverId: 'node-prisma-postgres' });
    expect(result.plan?.snapshot.blueprints).toHaveLength(1);
    expect(validateComposition(doc, 'storefront').plan?.digest).toBe(result.plan?.digest);
    expect(validateComposition(doc, 'identity-demo').valid).toBe(true);
  });

  it('supports a pool upload on a fresh project without changing the wire demo', () => {
    const doc = exampleComposition();
    const port = { id: 'db', contractId: 'sql.postgres', version: '1.0.0', binding: 'postgres-pool',
      features: { dialect: 'postgresql' } };
    const version = '1.0.0', runtime = 'node';
    doc.modules.push(
      { id: 'fixture-db', name: 'Pool fixture', type: 'database.relational', version, runtime, provides: [port], requires: [] },
      { id: 'fixture-api', name: 'API fixture', type: 'service.http', version, runtime, provides: [], requires: [port] },
    );
    doc.blueprints.push({ id: 'fixture', name: 'Fresh fixture', nodes: [
      { id: 'pool', moduleId: 'fixture-db', position: { x: 0, y: 0 } },
      { id: 'service', moduleId: 'fixture-api', position: { x: 100, y: 0 } },
    ], edges: [{ id: 'pool-to-service', source: 'pool', sourcePort: 'db', target: 'service', targetPort: 'db' }] });
    expect(validateComposition(doc, 'fixture').plan?.connections).toEqual([{ edgeId: 'pool-to-service', status: 'direct' }]);
    expect(validateComposition(doc, 'storefront').plan?.connections).toContainEqual({
      edgeId: 'db-api', status: 'driver', driverId: 'node-prisma-postgres',
    });
  });

  it('reports missing drivers and missing required connections', () => {
    const doc = exampleComposition();
    doc.drivers = [];
    doc.blueprints[0].edges = doc.blueprints[0].edges.filter(e => e.id !== 'api-web');
    const result = validateComposition(doc, 'storefront');
    expect(result.valid).toBe(false);
    expect(result.plan).toBeUndefined();
    expect(result.diagnostics.map(d => d.code)).toEqual(expect.arrayContaining(['DRIVER_MISSING', 'REQUIRED_PORT_MISSING']));
  });

  it('rejects missing references, duplicate edges and incompatible contracts', () => {
    const doc = exampleComposition();
    doc.blueprints[0].edges.push({ ...doc.blueprints[0].edges[0] }, {
      id: 'wrong', source: 'issuer', sourcePort: 'issuer', target: 'api', targetPort: 'database',
    }, { id: 'missing', source: 'absent', sourcePort: 'x', target: 'api', targetPort: 'database' });
    const result = validateComposition(doc, 'storefront');
    expect(result.valid).toBe(false);
    expect(result.diagnostics.map(d => d.code)).toEqual(expect.arrayContaining(['EDGE_DUPLICATE', 'PORT_OCCUPIED', 'EDGE_NODES']));
    const mismatch = exampleComposition();
    mismatch.blueprints[0].edges[0].source = 'issuer';
    mismatch.blueprints[0].edges[0].sourcePort = 'issuer';
    expect(validateComposition(mismatch, 'storefront').diagnostics.map(d => d.code)).toContain('CONTRACT_MISMATCH');
  });

  it('rejects cyclic build dependencies', () => {
    const doc = exampleComposition();
    doc.modules[0].requires = [{ ...doc.modules[1].provides[0], id: 'api' }];
    doc.blueprints[0].edges.push({ id: 'api-db', source: 'api', sourcePort: 'api', target: 'db', targetPort: 'api' });
    expect(validateComposition(doc, 'storefront').diagnostics.map(d => d.code)).toContain('DEPENDENCY_CYCLE');
  });
});

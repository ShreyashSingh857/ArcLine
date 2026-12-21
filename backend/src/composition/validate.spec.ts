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

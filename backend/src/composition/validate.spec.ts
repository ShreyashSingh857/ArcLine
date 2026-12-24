import type { CompositionDocument } from './types';
import { validateComposition } from './validate';

function fixture(): CompositionDocument {
  const port = { id: 'run', contractId: 'text.transform', version: '1.0.0', binding: 'local', features: { shape: 'text' } };
  return { schemaVersion: 1, revision: 0,
    contracts: [{ id: port.contractId, name: 'Text', version: port.version, bindings: ['local'], features: { shape: 'string' } }],
    modules: [
      { id: 'source', name: 'Source', type: 'function', runtime: 'node', version: '1.0.0', provides: [port], requires: [] },
      { id: 'consumer', name: 'Consumer', type: 'function', runtime: 'node', version: '1.0.0', provides: [], requires: [port] },
    ],
    blueprints: [{ id: 'app', name: 'App', nodes: [
      { id: 'a', moduleId: 'source', position: { x: 0, y: 0 } },
      { id: 'b', moduleId: 'consumer', position: { x: 1, y: 0 } },
    ], edges: [{ id: 'edge', source: 'a', sourcePort: 'run', target: 'b', targetPort: 'run' }] }] };
}

describe('Blueprint graph validation', () => {
  it('orders direct dependencies deterministically', () => {
    const doc = fixture(), result = validateComposition(doc, 'app');
    expect(result.plan?.nodeOrder).toEqual(['a', 'b']);
    expect(result.plan?.connections).toEqual([{ edgeId: 'edge', status: 'direct' }]);
    expect(validateComposition(doc, 'app').plan?.digest).toBe(result.plan?.digest);
  });
  it('rejects missing, duplicate and incompatible connections', () => {
    const doc = fixture();
    doc.blueprints[0].edges.push({ ...doc.blueprints[0].edges[0] });
    expect(validateComposition(doc, 'app').diagnostics.map(d => d.code)).toContain('EDGE_DUPLICATE');
    doc.blueprints[0].edges = [];
    expect(validateComposition(doc, 'app').diagnostics.map(d => d.code)).toContain('REQUIRED_PORT_MISSING');
    const mismatch = fixture();
    mismatch.modules[1].requires[0] = { ...mismatch.modules[1].requires[0], binding: 'remote' };
    expect(validateComposition(mismatch, 'app').valid).toBe(false);
  });
  it('rejects cycles', () => {
    const doc = fixture();
    doc.modules[0].requires = [{ ...doc.modules[0].provides[0], id: 'back' }];
    doc.modules[1].provides = [{ ...doc.modules[1].requires[0], id: 'out' }];
    doc.blueprints[0].edges.push({ id: 'back', source: 'b', sourcePort: 'out', target: 'a', targetPort: 'back' });
    expect(validateComposition(doc, 'app').diagnostics.map(d => d.code)).toContain('DEPENDENCY_CYCLE');
  });
});

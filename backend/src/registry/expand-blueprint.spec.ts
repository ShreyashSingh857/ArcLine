import { expandBlueprint, type PackageResolver } from './expand-blueprint';
import type { HubManifest } from './hub-client';
import { planModules } from './module-plan';
import { assembleModules } from '../build-worker/module-assembly';

const port = (id: string) => ({ id, contractId: 'example.value', version: '1.0.0', binding: 'in-process', features: {} });
const manifest = (id: string, provides: string[], requires: string[]): HubManifest => ({
  schemaVersion: 1, id, name: id, version: '1.0.0', runtime: 'node', type: 'utility',
  kind: 'function', entrypoint: 'src/index.mjs', provides: provides.map(port), requires: requires.map(port),
});
const packages: Record<string, HubManifest> = {
  source: manifest('source', ['value'], []),
  transform: manifest('transform', ['result'], ['input']),
  sink: manifest('sink', [], ['input']),
  composite: { ...manifest('composite', ['out'], ['in']), kind: 'composite', entrypoint: undefined,
    composition: { nodes: [{ id: 'transform', moduleVersionId: 'transform', config: { factor: 2 } }], edges: [],
      inputs: [{ portId: 'in', nodeId: 'transform', targetPort: 'input' }],
      outputs: [{ portId: 'out', nodeId: 'transform', sourcePort: 'result' }] } },
};
const resolver: PackageResolver = async id => {
  if (!packages[id]) throw new Error('Unavailable');
  return { manifest: structuredClone(packages[id]),
    files: [{ path: 'src/index.mjs', content: 'export function createModule(){return {ports:{}}}' }] };
};
const node = (id: string, moduleVersionId: string, config = {}) =>
  ({ id, moduleVersionId, config, position: { x: 0, y: 0 } });
const edge = (id: string, source: string, sourcePort: string, target: string, targetPort: string) =>
  ({ id, source, sourcePort, target, targetPort });

describe('Blueprint expansion', () => {
  it('expands composite boundaries, retains configuration and orders function dependencies', async () => {
    const expanded = await expandBlueprint([
      node('source', 'source'), node('group', 'composite', { children: { transform: { factor: 3 } } }), node('sink', 'sink'),
    ], [edge('a', 'source', 'value', 'group', 'in'), edge('b', 'group', 'out', 'sink', 'input')], resolver);
    const plan = planModules(expanded.document, 'arcline.saved-canvas', expanded.modules, []);
    expect(plan.assembly.nodeOrder).toEqual(['source', expect.stringMatching(/^n-/), 'sink']);
    expect(expanded.modules[1].config).toEqual({ factor: 3 });
    expect(assembleModules(plan.assembly).some(file => file.path === 'modules/source/src/index.mjs')).toBe(true);
  });

  it('rejects recursive composites and mismatched boundary declarations', async () => {
    const recursive: PackageResolver = async id => {
      const pkg = await resolver(id);
      if (id === 'composite') pkg.manifest.composition!.nodes[0].moduleVersionId = 'composite';
      return pkg;
    };
    await expect(expandBlueprint([node('group', 'composite')], [], recursive)).rejects.toThrow('recursively');
    const mismatch: PackageResolver = async id => {
      const pkg = await resolver(id);
      if (id === 'composite') pkg.manifest.requires[0].binding = 'other';
      return pkg;
    };
    await expect(expandBlueprint([node('group', 'composite')], [], mismatch)).rejects.toThrow('input does not match');
  });

  it('rejects missing bindings and detects cycles in expanded graphs', async () => {
    await expect(expandBlueprint([node('source', 'source'), node('sink', 'sink')],
      [{ id: 'a', source: 'source', target: 'sink' }], resolver)).rejects.toThrow('Choose valid');
    const expanded = await expandBlueprint([node('first', 'transform'), node('second', 'transform')],
      [edge('a', 'first', 'result', 'second', 'input'), edge('b', 'second', 'result', 'first', 'input')], resolver);
    expect(() => planModules(expanded.document, 'arcline.saved-canvas', expanded.modules, [])).toThrow('cyclic');
  });

  it('allows independent contract versions and rejects a connection between them', async () => {
    const versioned: PackageResolver = async id => {
      const pkg = await resolver(id);
      if (id === 'sink') pkg.manifest.requires[0].version = '2.0.0';
      return pkg;
    };
    const nodes = [node('source', 'source'), node('sink', 'sink')];
    const independent = await expandBlueprint(nodes, [], versioned);
    expect(independent.document.contracts).toHaveLength(2);
    const connected = await expandBlueprint(nodes, [edge('link', 'source', 'value', 'sink', 'input')], versioned);
    expect(() => planModules(connected.document, 'arcline.saved-canvas', connected.modules, [])).toThrow();
    expect(connected.modules[1].manifest.requires[0].contractId).toBe('example.value');
  });
});

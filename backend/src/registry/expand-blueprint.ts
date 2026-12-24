import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { BlueprintGraphEdge, BlueprintGraphNode } from '../projects/blueprint';
import type { AbstractModule, CompositionDocument, ContractDefinition, FeatureType, PortDefinition } from '../composition/types';
import type { ConcreteModuleInput } from '../build-worker/module-assembly';
import type { HubManifest } from './hub-client';

type Package = { manifest: HubManifest; files: ConcreteModuleInput['files'] };
type Endpoint = { nodeId: string; portId: string };
type Expanded = { inputs: Map<string, Endpoint>; outputs: Map<string, Endpoint> };
export type PackageResolver = (versionId: string) => Promise<Package>;

const identifier = (path: string[]) => 'n-' + createHash('sha256').update(JSON.stringify(path)).digest('hex').slice(0, 32);
const sameInterface = (left: PortDefinition, right: PortDefinition) =>
  left.contractId === right.contractId && left.version === right.version && left.binding === right.binding &&
  isDeepStrictEqual(left.features, right.features);
const featureType = (value: PortDefinition['features'][string]): FeatureType =>
  Array.isArray(value) ? 'strings' : typeof value as FeatureType;

/**
 * Expand published composite boundaries into a single executable dependency graph.
 * Every nested package is resolved with the caller's access rights.
 */
export async function expandBlueprint(nodes: BlueprintGraphNode[], edges: BlueprintGraphEdge[], resolve: PackageResolver) {
  const modules: ConcreteModuleInput[] = [];
  const profiles: AbstractModule[] = [];
  const connections: CompositionDocument['blueprints'][number]['edges'] = [];
  const graphNodes: CompositionDocument['blueprints'][number]['nodes'] = [];
  const cache = new Map<string, Package>();
  let visited = 0;

  async function expand(versionId: string, path: string[], ancestry: Set<string>, config: Record<string, unknown>): Promise<Expanded> {
    if (++visited > 128 || path.length > 9) throw new Error('Composite expansion exceeds the size or depth limit.');
    if (ancestry.has(versionId)) throw new Error('A composite references itself recursively.');
    let pkg = cache.get(versionId);
    if (!pkg) { pkg = await resolve(versionId); cache.set(versionId, pkg); }
    const manifest = pkg.manifest;
    if (manifest.kind !== 'composite') {
      if (!manifest.entrypoint) throw new Error('Executable module entrypoint is missing.');
      if (modules.length >= 32) throw new Error('The expanded blueprint exceeds 32 executable modules.');
      const nodeId = path.length === 1 && /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(path[0]) ? path[0] : identifier(path);
      const profileId = identifier(['profile', ...path]);
      modules.push({ nodeId, manifest: { entrypoint: manifest.entrypoint, provides: manifest.provides,
        requires: manifest.requires }, files: pkg.files, config });
      profiles.push({ id: profileId, name: manifest.name, type: manifest.type, runtime: manifest.runtime,
        version: manifest.version, provides: structuredClone(manifest.provides), requires: structuredClone(manifest.requires) });
      graphNodes.push({ id: nodeId, moduleId: profileId, position: { x: 0, y: 0 } });
      return { inputs: new Map(manifest.requires.map(p => [p.id, { nodeId, portId: p.id }])),
        outputs: new Map(manifest.provides.map(p => [p.id, { nodeId, portId: p.id }])) };
    }
    const composition = manifest.composition;
    if (!composition || !composition.nodes.length) throw new Error('Composite has no internal graph.');
    const nextAncestry = new Set(ancestry).add(versionId);
    const children = new Map<string, { endpoints: Expanded; manifest: HubManifest }>();
    const overrides = config.children && typeof config.children === 'object' && !Array.isArray(config.children)
      ? config.children as Record<string, unknown> : {};
    for (const child of composition.nodes) {
      if (children.has(child.id)) throw new Error('Duplicate composite node.');
      let childPackage = cache.get(child.moduleVersionId);
      if (!childPackage) { childPackage = await resolve(child.moduleVersionId); cache.set(child.moduleVersionId, childPackage); }
      const override = overrides[child.id];
      const childConfig = { ...(child.config ?? {}), ...(override && typeof override === 'object' && !Array.isArray(override)
        ? override as Record<string, unknown> : {}) };
      children.set(child.id, { manifest: childPackage.manifest,
        endpoints: await expand(child.moduleVersionId, [...path, child.id], nextAncestry, childConfig) });
    }
    function endpoint(nodeId: string, portId: string, direction: 'inputs' | 'outputs'): Endpoint {
      const found = children.get(nodeId)?.endpoints[direction].get(portId);
      if (!found) throw new Error('Composite references an unknown ' + direction + ' port.');
      return found;
    }
    for (const edge of composition.edges) {
      const source = endpoint(edge.source, edge.sourcePort, 'outputs');
      const target = endpoint(edge.target, edge.targetPort, 'inputs');
      connections.push({ id: identifier(['edge', ...path, edge.source, edge.sourcePort, edge.target, edge.targetPort]),
        source: source.nodeId, sourcePort: source.portId, target: target.nodeId, targetPort: target.portId });
    }
    const inputs = new Map<string, Endpoint>(), outputs = new Map<string, Endpoint>();
    for (const mapping of composition.inputs) {
      const exposed = manifest.requires.find(p => p.id === mapping.portId);
      const internal = children.get(mapping.nodeId)?.manifest.requires.find(p => p.id === mapping.targetPort);
      if (!exposed || !internal || inputs.has(mapping.portId) || !sameInterface(exposed, internal))
        throw new Error('Composite input does not match its internal required port.');
      inputs.set(mapping.portId, endpoint(mapping.nodeId, mapping.targetPort, 'inputs'));
    }
    for (const mapping of composition.outputs) {
      const exposed = manifest.provides.find(p => p.id === mapping.portId);
      const internal = children.get(mapping.nodeId)?.manifest.provides.find(p => p.id === mapping.sourcePort);
      if (!exposed || !internal || outputs.has(mapping.portId) || !sameInterface(exposed, internal))
        throw new Error('Composite output does not match its internal provided port.');
      outputs.set(mapping.portId, endpoint(mapping.nodeId, mapping.sourcePort, 'outputs'));
    }
    if (inputs.size !== manifest.requires.length || outputs.size !== manifest.provides.length)
      throw new Error('Every composite port must have an internal mapping.');
    return { inputs, outputs };
  }

  const roots = new Map<string, Expanded>();
  for (const node of nodes) {
    if (roots.has(node.id)) throw new Error('Duplicate Blueprint node.');
    roots.set(node.id, await expand(node.moduleVersionId, [node.id], new Set(), node.config));
  }
  for (const edge of edges) {
    const source = edge.sourcePort && roots.get(edge.source)?.outputs.get(edge.sourcePort);
    const target = edge.targetPort && roots.get(edge.target)?.inputs.get(edge.targetPort);
    if (!source || !target) throw new Error('Choose valid provided and required ports for every Blueprint connection.');
    connections.push({ id: edge.id, source: source.nodeId, sourcePort: source.portId, target: target.nodeId, targetPort: target.portId });
  }

  // The legacy validator indexes contracts by ID. Scope its internal IDs by version
  // when independent versions coexist. Published manifests retain their original IDs.
  const versions = new Map<string, Set<string>>();
  for (const profile of profiles) for (const port of [...profile.provides, ...profile.requires]) {
    const supported = versions.get(port.contractId) ?? new Set<string>();
    supported.add(port.version);
    versions.set(port.contractId, supported);
  }
  for (const profile of profiles) for (const port of [...profile.provides, ...profile.requires]) {
    if (versions.get(port.contractId)!.size > 1) port.contractId = identifier(['contract', port.contractId, port.version]);
  }
  const contracts = new Map<string, ContractDefinition>();
  for (const profile of profiles) for (const port of [...profile.provides, ...profile.requires]) {
    const existing = contracts.get(port.contractId);
    if (existing && existing.version !== port.version) throw new Error('Conflicting versions of contract ' + port.contractId + '.');
    const contract = existing ?? { id: port.contractId, name: port.contractId, version: port.version,
      bindings: [], features: {}, requiresDriver: false };
    if (!contract.bindings.includes(port.binding)) contract.bindings.push(port.binding);
    for (const [key, value] of Object.entries(port.features)) {
      const type = featureType(value);
      if (contract.features[key] && contract.features[key] !== type) throw new Error('Conflicting feature type for ' + port.contractId + '.' + key);
      contract.features[key] = type;
    }
    contracts.set(contract.id, contract);
  }
  const document: CompositionDocument = { schemaVersion: 1, revision: 0, contracts: [...contracts.values()],
    drivers: [], modules: profiles, blueprints: [{ id: 'arcline.saved-canvas', name: 'Blueprint', nodes: graphNodes, edges: connections }] };
  return { document, modules };
}

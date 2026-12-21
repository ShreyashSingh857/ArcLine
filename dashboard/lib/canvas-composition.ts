import type { Blueprint } from './api.ts';
import type { AbstractModule, LabBlueprint, LabDocument, Port } from './composition.ts';
import { moduleOrigin, type CatalogModule } from './catalog.ts';
import { nodeRole, roleVersionId } from './node-roles.ts';
import { matchesPort } from './module-compatibility.ts';

export const canvasId = 'arcline.saved-canvas';
const defaults = new Map([
  ['dev-postgres-1', 'database'], ['dev-rest-api-1', 'backend'],
  ['demo-postgresql-v1', 'database'], ['demo-rest-api-v1', 'backend'],
  ['demo-auth-v1', 'verifier'], ['demo-security-oauth-v1', 'issuer'],
  ['demo-ui-web-v1', 'frontend'], ['demo-ui-dashboard-v1', 'frontend'],
]);

function portsMatch(left: Port[], right: Port[]) {
  return left.length === right.length && left.every((port, index) => {
    const other = right[index];
    return port.id === other.id && port.contractId === other.contractId && port.version === other.version &&
      port.binding === other.binding && Object.keys(port.features).length === Object.keys(other.features).length &&
      Object.entries(port.features).every(([name, value]) => JSON.stringify(other.features[name]) === JSON.stringify(value));
  });
}

function matchesProfile(manifest: AbstractModule, profile: AbstractModule) {
  return manifest.id === profile.id && manifest.name === profile.name && manifest.version === profile.version &&
    manifest.type === profile.type && manifest.runtime === profile.runtime && manifest.dataAccess === profile.dataAccess &&
    portsMatch(manifest.provides, profile.provides) && portsMatch(manifest.requires, profile.requires);
}

// Topology always comes from the saved editor revision, with runtime settings kept on the canvas.
export function projectCanvas(canvas: Blueprint, doc: LabDocument, catalog: readonly CatalogModule[] = []): LabBlueprint {
  const previous = doc.blueprints.find(b => b.id === canvasId);
  const previousNodes = new Map(previous?.nodes.map(n => [n.id, n.moduleId]));
  const modules = new Map(doc.modules.map(m => [m.id, m]));
  const packages = new Map(catalog.filter(item => moduleOrigin(item) === 'upload').map(item => [item.versionId, item.manifest]));
  const mapped = new Map<string, string>();
  const nodes = canvas.nodes.map(node => {
    const { id, position, moduleVersionId } = node;
    const manifest = packages.get(moduleVersionId);
    const profile = manifest && modules.get(manifest.id);
    const role = nodeRole(node);
    const candidate = manifest
      ? (profile && matchesProfile(manifest, profile) ? profile.id : undefined)
      : role && moduleVersionId !== roleVersionId(role) ? undefined : previousNodes.get(id) ?? defaults.get(moduleVersionId);
    const moduleId = candidate && modules.has(candidate) ? candidate : 'unmapped';
    mapped.set(id, moduleId);
    return { id, position, moduleId };
  });
  const edges = canvas.edges.map(({ id, source, target }) => {
    const old = previousNodes.get(source) === mapped.get(source) && previousNodes.get(target) === mapped.get(target)
      ? previous?.edges.find(e => e.id === id && e.source === source && e.target === target)
      : undefined;
    const providers = modules.get(mapped.get(source)!)?.provides ?? [];
    const consumers = modules.get(mapped.get(target)!)?.requires ?? [];
    const pairs = providers.flatMap(p => consumers
      .filter(c => p.contractId === c.contractId && p.version === c.version && p.binding === c.binding)
      .map(c => ({ ids: [p.id, c.id], direct: matchesPort(p, c) })));
    const direct = pairs.filter(pair => pair.direct);
    // One contract-aligned shape mismatch can still be reviewed for an adapter.
    const [sourcePort, targetPort] = (direct.length === 1 ? direct[0].ids : pairs.length === 1 ? pairs[0].ids : undefined)
      ?? ['unmapped', 'unmapped'];
    return { id, source, target,
      sourcePort: providers.find(p => p.id === old?.sourcePort)?.id ?? sourcePort,
      targetPort: consumers.find(c => c.id === old?.targetPort)?.id ?? targetPort,
      ...(old?.driverId ? { driverId: old.driverId } : {}) };
  });
  return { id: canvasId, name: canvas.name ?? 'Main blueprint', nodes, edges };
}

import type { Blueprint } from './api.ts';
import type { LabBlueprint, LabDocument } from './composition.ts';

export const canvasId = 'arcline.saved-canvas';
const defaults = new Map([
  ['dev-postgres-1', 'database'], ['dev-rest-api-1', 'backend'],
  ['demo-postgresql-v1', 'database'], ['demo-rest-api-v1', 'backend'],
  ['demo-auth-v1', 'verifier'], ['demo-security-oauth-v1', 'issuer'],
  ['demo-ui-web-v1', 'frontend'], ['demo-ui-dashboard-v1', 'frontend'],
]);

// Topology always comes from the saved editor revision. Only reuse bindings by stable identity.
export function projectCanvas(canvas: Blueprint, doc: LabDocument): LabBlueprint {
  const previous = doc.blueprints.find(b => b.id === canvasId);
  const modules = new Map(doc.modules.map(m => [m.id, m]));
  const mapped = new Map<string, string>();
  const nodes = canvas.nodes.map(({ id, position, moduleVersionId }) => {
    const candidate = previous?.nodes.find(n => n.id === id)?.moduleId ?? defaults.get(moduleVersionId);
    const moduleId = candidate && modules.has(candidate) ? candidate : 'unmapped';
    mapped.set(id, moduleId);
    return { id, position, moduleId };
  });
  const edges = canvas.edges.map(({ id, source, target }) => {
    const old = previous?.edges.find(e => e.id === id && e.source === source && e.target === target);
    const providers = modules.get(mapped.get(source)!)?.provides ?? [];
    const consumers = modules.get(mapped.get(target)!)?.requires ?? [];
    const pairs = providers.flatMap(p => consumers.filter(c => p.contractId === c.contractId).map(c => [p.id, c.id]));
    const [sourcePort, targetPort] = pairs.length === 1 ? pairs[0] : ['unmapped', 'unmapped'];
    return { id, source, target,
      sourcePort: providers.find(p => p.id === old?.sourcePort)?.id ?? sourcePort,
      targetPort: consumers.find(c => c.id === old?.targetPort)?.id ?? targetPort,
      ...(old?.driverId ? { driverId: old.driverId } : {}) };
  });
  return { id: canvasId, name: canvas.name ?? 'Main blueprint', nodes, edges };
}

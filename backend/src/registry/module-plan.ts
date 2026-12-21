import { randomUUID } from 'node:crypto';
import type { AdapterRequest } from '../ai/adapter-agent';
import type { AbstractModule, CompositionDocument } from '../composition/types';
import { validateComposition } from '../composition/validate';
import type { AssemblyInput, ConcreteModuleInput } from '../build-worker/module-assembly';

export type AdapterTask = { edgeIndex: number; request: AdapterRequest };
export type ModulePlan = { assembly: AssemblyInput; adapters: AdapterTask[] };

// Validate the exact selected Hub definitions. Explicit adapters may transform
// feature shapes within the same versioned contract and binding.
export function planModules(doc: CompositionDocument, blueprintId: string,
  modules: ConcreteModuleInput[], adapterEdges: string[]): ModulePlan {
  const graph = doc.blueprints.find(b => b.id === blueprintId);
  if (!graph || !graph.nodes.length || graph.nodes.length > 32 || graph.edges.length > 64 ||
      modules.length !== graph.nodes.length || new Set(adapterEdges).size !== adapterEdges.length ||
      adapterEdges.some(id => !graph.edges.some(e => e.id === id)) || graph.edges.some(e => e.driverId)) throw new Error('Invalid module graph or unsupported driver');
  const selected = new Map(modules.map(m => [m.nodeId, m]));
  if (selected.size !== modules.length || graph.nodes.some(n => !selected.has(n.id))) throw new Error('Invalid module selections');
  const virtual = structuredClone(doc);
  const bp = virtual.blueprints.find(b => b.id === blueprintId)!;
  // Separate instances keep one adapted connection from changing another instance.
  const instances = new Map<string, AbstractModule>();
  for (const [i, node] of bp.nodes.entries()) {
    const original = doc.modules.find(m => m.id === node.moduleId);
    if (!original) throw new Error('Unknown module');
    const instance = structuredClone(original);
    instance.id = 'instance-' + i + '-' + randomUUID();
    virtual.modules.push(instance); node.moduleId = instance.id; instances.set(node.id, instance);
  }
  const tasks: AdapterTask[] = [];
  for (const [index, edge] of graph.edges.entries()) {
    if (!adapterEdges.includes(edge.id)) continue;
    const source = instances.get(edge.source), target = instances.get(edge.target);
    const offer = source?.provides.find(p => p.id === edge.sourcePort);
    const need = target?.requires.find(p => p.id === edge.targetPort);
    if (!offer || !need || offer.contractId !== need.contractId || offer.version !== need.version ||
        offer.binding !== need.binding || edge.driverId) throw new Error('Adapter requires the same contract, version and binding');
    const contract = doc.contracts.find(c => c.id === offer.contractId);
    if (!contract || contract.requiresDriver) throw new Error('Driver contracts cannot use AI shape adapters');
    const entry = (id: string) => {
      const m = selected.get(id);
      const entrypoint = m?.files.find(f => f.path === m.manifest.entrypoint)?.content ?? '';
      const check = m?.files.find(f => f.path === 'src/contract-check.mjs')?.content ?? '';
      const guide = m?.files.find(f => f.path === 'src/adapter-guide.md')?.content ?? '';
      return ((guide ? 'Port interface guide:\n' + guide + '\n' : '') + entrypoint +
        (check ? '\nConsumer contract checks:\n' + check : '')).slice(0, 30000);
    };
    tasks.push({ edgeIndex: index, request: { sourcePort: offer, targetPort: structuredClone(need),
      sourceContract: contract, targetContract: contract, runtime: 'node',
      sourceInterface: entry(edge.source), targetInterface: entry(edge.target) } });
    need.features = structuredClone(offer.features);
  }
  const result = validateComposition(virtual, blueprintId);
  if (!result.plan) throw new Error(result.diagnostics.map(d => d.message).join(' ').slice(0, 1000));
  return { assembly: { modules, nodeOrder: result.plan.nodeOrder,
    connections: graph.edges.map(e => ({ source: e.source, target: e.target, sourcePort: e.sourcePort, targetPort: e.targetPort })) }, adapters: tasks };
}

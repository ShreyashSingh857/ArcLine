import { createHash } from 'node:crypto';
import { validateContractDefinitions, validatePortCompatibility } from './contracts';
import { resolveDriver, validateDriverDefinitions } from './drivers';
import { CompositionDiagnostic, CompositionDocument, CompositionValidation, DriverResolution } from './types';

export function validateComposition(doc: CompositionDocument, blueprintId: string): CompositionValidation {
  const diagnostics = [...validateContractDefinitions(doc), ...validateDriverDefinitions(doc)];
  const connections: DriverResolution[] = [];
  const add = (code: string, message: string, extra: Partial<CompositionDiagnostic> = {}) =>
    diagnostics.push({ code, message, severity: 'error', ...extra });
  const blueprintIds = new Set<string>();
  for (const b of doc.blueprints) {
    if (blueprintIds.has(b.id)) add('BLUEPRINT_DUPLICATE', 'Duplicate blueprint ID ' + b.id + '.');
    blueprintIds.add(b.id);
  }
  const blueprint = doc.blueprints.find(b => b.id === blueprintId);
  if (!blueprint) {
    add('BLUEPRINT_UNKNOWN', 'Blueprint was not found.');
    return { valid: false, diagnostics, connections };
  }
  if (!blueprint.nodes.length) add('BLUEPRINT_EMPTY', 'Add at least one module instance.');
  const nodes = new Map<string, typeof blueprint.nodes[number]>();
  const modules = new Map(doc.modules.map(m => [m.id, m]));
  for (const node of blueprint.nodes) {
    if (nodes.has(node.id)) add('NODE_DUPLICATE', 'Duplicate node ' + node.id + '.', { nodeId: node.id });
    nodes.set(node.id, node);
    if (!modules.has(node.moduleId)) add('MODULE_UNKNOWN', 'Unknown module ' + node.moduleId + '.', { nodeId: node.id });
  }
  const edgeIds = new Set<string>();
  const occupied = new Set<string>();
  const adjacency = new Map([...nodes.keys()].map(id => [id, [] as string[]]));
  const incoming = new Map([...nodes.keys()].map(id => [id, 0]));
  for (const edge of blueprint.edges) {
    const reject = (code: string, message: string) => {
      const diagnostic: CompositionDiagnostic = { code, message, severity: 'error', edgeId: edge.id };
      diagnostics.push(diagnostic); connections.push({ edgeId: edge.id, status: 'rejected', diagnostics: [diagnostic] });
    };
    if (edgeIds.has(edge.id)) { reject('EDGE_DUPLICATE', 'Duplicate edge ID.'); continue; }
    edgeIds.add(edge.id);
    const source = nodes.get(edge.source), target = nodes.get(edge.target);
    if (!source || !target || source.id === target.id) { reject('EDGE_NODES', 'Choose two existing, distinct nodes.'); continue; }
    const provider = modules.get(source.moduleId), consumer = modules.get(target.moduleId);
    const offer = provider?.provides.find(p => p.id === edge.sourcePort);
    const requirement = consumer?.requires.find(p => p.id === edge.targetPort);
    if (!provider || !consumer || !offer || !requirement) { reject('EDGE_PORT', 'The selected module port does not exist.'); continue; }
    const targetKey = JSON.stringify([edge.target, edge.targetPort]);
    if (occupied.has(targetKey)) { reject('PORT_OCCUPIED', 'A required port accepts one connection.'); continue; }
    occupied.add(targetKey);
    const mismatch = validatePortCompatibility(offer, requirement, doc.contracts, edge.id);
    if (mismatch.length) {
      diagnostics.push(...mismatch); connections.push({ edgeId: edge.id, status: 'rejected', diagnostics: mismatch }); continue;
    }
    const contract = doc.contracts.find(c => c.id === requirement.contractId);
    if (!contract) { reject('CONTRACT_UNKNOWN', 'The port contract does not exist.'); continue; }
    const resolution = resolveDriver(edge, consumer, contract, doc.drivers);
    connections.push(resolution); diagnostics.push(...resolution.diagnostics);
    if (resolution.status !== 'rejected') {
      adjacency.get(source.id)!.push(target.id);
      incoming.set(target.id, incoming.get(target.id)! + 1);
    }
  }
  for (const node of nodes.values()) {
    for (const port of modules.get(node.moduleId)?.requires ?? []) {
      if (!occupied.has(JSON.stringify([node.id, port.id])))
        add('REQUIRED_PORT_MISSING', 'Connect required port ' + port.id + '.', { nodeId: node.id, portId: port.id });
    }
  }
  // A build dependency must be available before its consumer in the preview.
  const order: string[] = [];
  const ready = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  for (let i = 0; i < ready.length; i++) {
    const id = ready[i]; order.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const count = incoming.get(next)! - 1; incoming.set(next, count);
      if (count === 0) ready.push(next);
    }
  }
  if (order.length !== nodes.size) add('DEPENDENCY_CYCLE', 'This preview does not support cyclic build dependencies.');
  const valid = !diagnostics.some(d => d.severity === 'error');
  if (!valid) return { valid, diagnostics, connections };
  const usedModules = new Set(blueprint.nodes.map(n => n.moduleId));
  const selectedModules = doc.modules.filter(m => usedModules.has(m.id));
  const usedContracts = new Set(selectedModules.flatMap(m => [...m.provides, ...m.requires].map(p => p.contractId)));
  const usedDrivers = new Set(connections.flatMap(c => c.driverId ? [c.driverId] : []));
  const snapshot: CompositionDocument = { schemaVersion: 1, revision: doc.revision,
    contracts: doc.contracts.filter(c => usedContracts.has(c.id)), drivers: doc.drivers.filter(d => usedDrivers.has(d.id)),
    modules: selectedModules, blueprints: [blueprint] };
  const resolved = connections.flatMap(c => c.status === 'rejected' ? [] :
    [{ edgeId: c.edgeId, status: c.status, ...(c.driverId ? { driverId: c.driverId } : {}) }]);
  const digest = 'sha256:' + createHash('sha256').update(JSON.stringify({ snapshot, order, resolved })).digest('hex');
  return { valid, diagnostics, connections, plan: { schemaVersion: 1, stage: 'metadata-preview',
    blueprintId, digest, nodeOrder: order, connections: resolved, snapshot } };
}

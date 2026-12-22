import { Injectable } from '@nestjs/common';
import { validatePortCompatibility, sharePortInterface } from '../composition/contracts';
import { CompositionService } from '../composition/composition.service';
import type { ContractDefinition, FeatureType, PortDefinition } from '../composition/types';
import { HubClient } from '../registry/hub-client';
import type { BlueprintGraphEdge } from './blueprint';
import { ProjectsService } from './projects.service';

export type EdgeCompatibility = {
  edgeId: string;
  status: 'unbound' | 'compatible' | 'needs-adapter' | 'incompatible';
  reason: string;
};

export function checkBlueprintPortPair(edge: BlueprintGraphEdge, provided: PortDefinition[], required: PortDefinition[],
  contracts: ContractDefinition[]): EdgeCompatibility {
  const result = (status: EdgeCompatibility['status'], reason: string) => ({ edgeId: edge.id, status, reason });
  if (!edge.sourcePort || !edge.targetPort) return result('unbound', 'Choose a provided port and a required port in Blueprint.');
  const offer = provided.find(port => port.id === edge.sourcePort);
  const need = required.find(port => port.id === edge.targetPort);
  if (!offer || !need) return result('incompatible', 'A selected port does not exist in the pinned versions. Choose the ports again.');
  const registered = contracts.find(contract => contract.id === offer.contractId);
  // An imported contract takes precedence. Otherwise compare the published provider declaration.
  const contract = registered ?? { id: offer.contractId, version: offer.version, name: offer.contractId,
    bindings: [offer.binding], requiresDriver: false, features: Object.fromEntries(Object.entries(offer.features)
      .map(([key, value]) => [key, (Array.isArray(value) ? 'strings' : typeof value) as FeatureType])) };
  const diagnostics = validatePortCompatibility(offer, need, [contract], edge.id);
  const mismatch = diagnostics.find(issue => ['CONTRACT_MISMATCH', 'VERSION_MISMATCH', 'BINDING_MISMATCH'].includes(issue.code));
  if (mismatch) return result('incompatible', mismatch.message);
  if (registered && Object.keys(registered.features).some(key => !Object.hasOwn(offer.features, key))) {
    return result('incompatible', 'The provider is missing a feature declared by the project contract.');
  }
  if (contract.requiresDriver) return result('incompatible', 'This project contract requires a driver. The current ModuleHub build supports direct ports and shape adapters.');
  if (!diagnostics.length) return result('compatible', 'Contract, version, binding, and required features match.');
  const reason = diagnostics.map(issue => issue.message).join(' ');
  if (sharePortInterface(offer, need) && diagnostics.every(issue => issue.code === 'FEATURE_MISMATCH')) {
    return result('needs-adapter', reason + ' Review an adapter before building.');
  }
  return result('incompatible', reason);
}

@Injectable()
export class BlueprintCompatibilityService {
  constructor(private readonly projects: ProjectsService, private readonly composition: CompositionService,
    private readonly hub: HubClient) {}

  async check(userId: string, projectId: string, authorization: string) {
    // Authorize the project before contacting the registry.
    const canvas = await this.projects.blueprint(userId, projectId);
    const [doc, manifests] = await Promise.all([
      this.composition.get(userId, projectId), this.hub.visibleManifests(authorization),
    ]);
    const byNode = new Map(canvas.nodes.map(node => [node.id, manifests.get(node.moduleVersionId)]));
    const edges = canvas.edges.map(edge => {
      const provider = byNode.get(edge.source), consumer = byNode.get(edge.target);
      if (!provider || !consumer) return { edgeId: edge.id, status: 'unbound' as const,
        reason: 'Select an accessible published implementation for both nodes.' };
      return checkBlueprintPortPair(edge, provider.provides, consumer.requires, doc.contracts);
    });
    const connected = new Set(canvas.edges.filter((_, index) => ['compatible', 'needs-adapter'].includes(edges[index].status))
      .map(edge => JSON.stringify([edge.target, edge.targetPort])));
    const missing = canvas.nodes.flatMap(node => (byNode.get(node.id)?.requires ?? [])
      .filter(port => !connected.has(JSON.stringify([node.id, port.id])))
      .map(port => ({ nodeId: node.id, portId: port.id })));
    return { revision: canvas.revision, edges, missing };
  }
}

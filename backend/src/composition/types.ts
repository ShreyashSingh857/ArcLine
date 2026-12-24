export type FeatureValue = string | number | boolean | string[];
export type FeatureType = 'string' | 'number' | 'boolean' | 'strings';
export type PortFeatures = Record<string, FeatureValue>;

export interface ContractDefinition {
  id: string;
  name: string;
  version: string;
  bindings: string[];
  features: Record<string, FeatureType>;
}

export interface PortDefinition {
  id: string;
  contractId: string;
  version: string;
  binding: string;
  features: PortFeatures;
}

export interface AbstractModule {
  id: string;
  name: string;
  type: string;
  version: string;
  runtime: string;
  dataAccess?: string;
  provides: PortDefinition[];
  requires: PortDefinition[];
}

export interface CompositionNode {
  id: string;
  moduleId: string;
  position: { x: number; y: number };
}

export interface CompositionEdge {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
}

export interface CompositionBlueprint {
  id: string;
  name: string;
  nodes: CompositionNode[];
  edges: CompositionEdge[];
}

export interface CompositionDocument {
  schemaVersion: 1;
  revision: number;
  contracts: ContractDefinition[];
  modules: AbstractModule[];
  blueprints: CompositionBlueprint[];
}

export interface CompositionDiagnostic {
  code: string;
  message: string;
  severity: 'error' | 'warning';
  nodeId?: string;
  edgeId?: string;
  portId?: string;
}

export interface ConnectionResolution {
  edgeId: string;
  status: 'direct' | 'rejected';
  diagnostics: CompositionDiagnostic[];
}

export interface CompositionValidation {
  valid: boolean;
  diagnostics: CompositionDiagnostic[];
  connections: ConnectionResolution[];
  plan?: ValidationPlan;
}

export interface ValidationPlan {
  schemaVersion: 1;
  stage: 'validated';
  blueprintId: string;
  digest: string;
  nodeOrder: string[];
  connections: { edgeId: string; status: 'direct' }[];
  snapshot: CompositionDocument;
}

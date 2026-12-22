import { CompositionDiagnostic, CompositionDocument, ContractDefinition, FeatureType, FeatureValue, PortDefinition } from './types';

const identifier = /^[a-zA-Z][a-zA-Z0-9_.-]{0,99}$/;
const version = /^\d+\.\d+\.\d+$/;
const featureTypes: FeatureType[] = ['string', 'number', 'boolean', 'strings'];
function matches(value: FeatureValue, type: FeatureType): boolean {
  if (type === 'strings') return Array.isArray(value) && value.every(v => typeof v === 'string' && v.trim().length > 0) && new Set(value).size === value.length;
  if (type === 'string') return typeof value === 'string' && value.trim().length > 0;
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === type;
}
function error(code: string, message: string, extra: Partial<CompositionDiagnostic> = {}): CompositionDiagnostic {
  return { code, message, severity: 'error', ...extra };
}
function portErrors(port: PortDefinition, contracts: ContractDefinition[], extra: Partial<CompositionDiagnostic>): CompositionDiagnostic[] {
  const result: CompositionDiagnostic[] = [];
  if (!identifier.test(port.id)) result.push(error('PORT_ID', 'Invalid port identifier.', extra));
  const contract = contracts.find(c => c.id === port.contractId);
  if (!contract) return [...result, error('CONTRACT_UNKNOWN', 'Unknown contract ' + port.contractId + '.', extra)];
  if (port.version !== contract.version) result.push(error('CONTRACT_VERSION', 'Port version must match the registered contract.', extra));
  if (!contract.bindings.includes(port.binding)) result.push(error('BINDING_UNKNOWN', 'Binding is not supported by the contract.', extra));
  for (const [key, value] of Object.entries(port.features)) {
    if (!Object.hasOwn(contract.features, key) || !matches(value, contract.features[key]))
      result.push(error('FEATURE_TYPE', 'Unknown or invalid feature ' + key + '.', extra));
  }
  return result;
}

export function validateContractDefinitions(doc: CompositionDocument): CompositionDiagnostic[] {
  const result: CompositionDiagnostic[] = [];
  const seen = new Set<string>();
  for (const c of doc.contracts) {
    if (!identifier.test(c.id) || seen.has(c.id)) result.push(error('CONTRACT_ID', 'Invalid or duplicate contract ID ' + c.id + '.'));
    seen.add(c.id);
    if (!version.test(c.version)) result.push(error('CONTRACT_VERSION', 'Invalid version for ' + c.id + '.'));
    if (!c.name.trim() || !c.bindings.length || c.bindings.some(b => !identifier.test(b)) || new Set(c.bindings).size !== c.bindings.length)
      result.push(error('CONTRACT_BINDINGS', 'Invalid name or bindings for ' + c.id + '.'));
    for (const [key, type] of Object.entries(c.features)) {
      if (!identifier.test(key) || !featureTypes.includes(type)) result.push(error('FEATURE_DEFINITION', 'Invalid feature definition ' + key + '.'));
    }
  }
  const modules = new Set<string>();
  for (const m of doc.modules) {
    if (!identifier.test(m.id) || modules.has(m.id)) result.push(error('MODULE_ID', 'Invalid or duplicate module ID ' + m.id + '.'));
    modules.add(m.id);
    if (!version.test(m.version) || !m.name.trim() || !identifier.test(m.type) || !identifier.test(m.runtime) ||
      (m.dataAccess !== undefined && !identifier.test(m.dataAccess))) result.push(error('MODULE_METADATA', 'Invalid metadata for module ' + m.id + '.'));
    const ports = new Set<string>();
    for (const port of m.provides) {
      const contract = doc.contracts.find(c => c.id === port.contractId);
      if (contract) for (const key of Object.keys(contract.features)) {
        if (!Object.hasOwn(port.features, key))
          result.push(error('FEATURE_MISSING', 'Provider must declare feature ' + key + '.', { nodeId: m.id, portId: port.id }));
      }
    }
    for (const port of [...m.provides, ...m.requires]) {
      const extra = { nodeId: m.id, portId: port.id };
      if (ports.has(port.id)) result.push(error('PORT_DUPLICATE', 'Duplicate port ID ' + port.id + '.', extra));
      ports.add(port.id);
      result.push(...portErrors(port, doc.contracts, extra));
    }
  }
  return result;
}

export function validatePortCompatibility(provider: PortDefinition, consumer: PortDefinition, contracts: ContractDefinition[], edgeId: string): CompositionDiagnostic[] {
  const extra = { edgeId };
  const result = [...portErrors(provider, contracts, extra), ...portErrors(consumer, contracts, extra)];
  if (provider.contractId !== consumer.contractId) result.push(error('CONTRACT_MISMATCH', 'Ports use different contracts.', extra));
  if (provider.version !== consumer.version) result.push(error('VERSION_MISMATCH', 'Contract versions differ.', extra));
  if (provider.binding !== consumer.binding) result.push(error('BINDING_MISMATCH', 'Port bindings differ.', extra));
  if (result.length) return result;
  for (const [key, needed] of Object.entries(consumer.features)) {
    const offered = provider.features[key];
    const satisfied = Array.isArray(needed) ? Array.isArray(offered) && needed.every(v => offered.includes(v)) : offered === needed;
    if (!satisfied) result.push(error('FEATURE_MISMATCH', 'Provider does not satisfy feature ' + key + '.', extra));
  }
  return result;
}

export function sharePortInterface(provider: PortDefinition, consumer: PortDefinition): boolean {
  return provider.contractId === consumer.contractId && provider.version === consumer.version && provider.binding === consumer.binding;
}

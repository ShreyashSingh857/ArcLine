import type { AbstractModule, CompositionDiagnostic, CompositionDocument, CompositionEdge, ContractDefinition, DriverDefinition, DriverResolution } from './types';

const identifier = /^[a-z][a-z0-9._-]{0,99}$/;
const version = /^\d+\.\d+\.\d+$/;
const label = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 100;

export function validateDriverDefinitions(doc: CompositionDocument): CompositionDiagnostic[] {
  const errors: CompositionDiagnostic[] = [];
  const seen = new Set<string>();
  for (const driver of doc.drivers) {
    const error = (code: string, message: string) => errors.push({ code, message: 'Driver ' + driver.id + ': ' + message, severity: 'error' });
    if (!identifier.test(driver.id) || seen.has(driver.id)) error('DRIVER_ID', 'invalid or duplicate identifier.');
    seen.add(driver.id);
    if (!label(driver.name) || !label(driver.runtime) || (driver.dataAccess !== undefined && !label(driver.dataAccess)) || !version.test(driver.version))
      error('DRIVER_METADATA', 'name, runtime, version or data access is invalid.');
    const contract = doc.contracts.find(c => c.id === driver.contractId);
    if (!contract) error('DRIVER_CONTRACT', 'unknown contract ' + driver.contractId + '.');
    else {
      if (driver.version !== contract.version) error('DRIVER_VERSION', 'contract version does not match.');
      if (!contract.bindings.includes(driver.binding)) error('DRIVER_BINDING', 'binding is not supported by the contract.');
    }
  }
  return errors;
}

// Drivers describe build-time integration choices. No package is loaded or executed.
export function resolveDriver(edge: CompositionEdge, consumer: AbstractModule, contract: ContractDefinition, drivers: DriverDefinition[]): DriverResolution {
  const reject = (code: string, message: string): DriverResolution => ({
    edgeId: edge.id, status: 'rejected', diagnostics: [{ code, message, severity: 'error', edgeId: edge.id, portId: edge.targetPort }],
  });
  const port = consumer.requires.find(p => p.id === edge.targetPort);
  if (!port || port.contractId !== contract.id || port.version !== contract.version || !contract.bindings.includes(port.binding))
    return reject('DRIVER_PORT', 'The consumer port does not match the selected contract.');
  const matches = (driver: DriverDefinition) => driver.contractId === contract.id && driver.version === contract.version &&
    driver.binding === port.binding && driver.runtime === consumer.runtime && driver.dataAccess === consumer.dataAccess;
  if (edge.driverId !== undefined) {
    const selected = drivers.find(d => d.id === edge.driverId);
    if (!selected) return reject('DRIVER_NOT_FOUND', 'The selected driver does not exist.');
    if (!matches(selected)) return reject('DRIVER_MISMATCH', 'The selected driver does not match the contract, binding, runtime and data access.');
    return { edgeId: edge.id, status: 'driver', driverId: selected.id, diagnostics: [] };
  }
  if (!contract.requiresDriver) return { edgeId: edge.id, status: 'direct', diagnostics: [] };
  const candidates = drivers.filter(matches);
  if (!candidates.length) return reject('DRIVER_MISSING', 'No compatible driver is available.');
  if (candidates.length > 1) return reject('DRIVER_AMBIGUOUS', 'Select one of the compatible drivers explicitly.');
  return { edgeId: edge.id, status: 'driver', driverId: candidates[0].id, diagnostics: [] };
}

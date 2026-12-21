import { resolveDriver, validateDriverDefinitions } from './drivers';
import type { AbstractModule, CompositionDocument, CompositionEdge, ContractDefinition, DriverDefinition } from './types';

const contract: ContractDefinition = { id: 'sql.postgres', name: 'Postgres', version: '1.0.0',
  bindings: ['postgres-wire'], features: {}, requiresDriver: true };
const consumer: AbstractModule = { id: 'api', name: 'API', type: 'service.http', version: '1.0.0', runtime: 'node',
  dataAccess: 'prisma', provides: [], requires: [{ id: 'db', contractId: contract.id, version: contract.version,
    binding: 'postgres-wire', features: {} }] };
const edge: CompositionEdge = { id: 'edge', source: 'db', sourcePort: 'sql', target: 'api', targetPort: 'db' };
const driver: DriverDefinition = { id: 'prisma-pg', name: 'Prisma PostgreSQL', contractId: contract.id,
  version: contract.version, binding: 'postgres-wire', runtime: 'node', dataAccess: 'prisma' };

describe('metadata driver resolution', () => {
  it('resolves a unique compatible driver', () => {
    expect(resolveDriver(edge, consumer, contract, [driver])).toMatchObject({ status: 'driver', driverId: driver.id });
  });
  it('rejects missing, ambiguous and explicitly mismatched drivers', () => {
    expect(resolveDriver(edge, consumer, contract, []).diagnostics[0].code).toBe('DRIVER_MISSING');
    expect(resolveDriver(edge, consumer, contract, [driver, { ...driver, id: 'other' }]).diagnostics[0].code).toBe('DRIVER_AMBIGUOUS');
    expect(resolveDriver({ ...edge, driverId: 'missing' }, consumer, contract, [driver]).diagnostics[0].code).toBe('DRIVER_NOT_FOUND');
    for (const mismatch of [{ runtime: 'python' }, { dataAccess: 'raw' }, { binding: 'mysql-wire' }, { version: '2.0.0' }, { contractId: 'other' }]) {
      expect(resolveDriver({ ...edge, driverId: driver.id }, consumer, contract, [{ ...driver, ...mismatch }]).diagnostics[0].code).toBe('DRIVER_MISMATCH');
    }
  });
  it('allows direct connections for contracts without a driver requirement', () => {
    expect(resolveDriver(edge, consumer, { ...contract, requiresDriver: false }, []).status).toBe('direct');
    expect(resolveDriver({ ...edge, targetPort: 'missing' }, consumer, contract, []).status).toBe('rejected');
  });
  it('validates driver definitions and referenced contracts', () => {
    const doc: CompositionDocument = { schemaVersion: 1, revision: 0, contracts: [contract], drivers: [driver], modules: [], blueprints: [] };
    expect(validateDriverDefinitions(doc)).toEqual([]);
    const invalid = validateDriverDefinitions({ ...doc, drivers: [driver, { ...driver, version: '2.0.0', binding: 'bad' },
      { ...driver, id: 'other', contractId: 'missing' }] });
    expect(invalid.map(e => e.code)).toEqual(expect.arrayContaining(['DRIVER_ID', 'DRIVER_VERSION', 'DRIVER_BINDING', 'DRIVER_CONTRACT']));
  });
});

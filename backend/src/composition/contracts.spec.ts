import { validateContractDefinitions, validatePortCompatibility } from './contracts';
import { CompositionDocument, ContractDefinition, PortDefinition } from './types';

const contract: ContractDefinition = { id: 'sql.postgres', name: 'PostgreSQL', version: '1.0.0',
  bindings: ['postgres-wire'], features: { tls: 'boolean', isolation: 'strings', dialect: 'string' }, requiresDriver: true };
const provider: PortDefinition = { id: 'db', contractId: contract.id, version: '1.0.0', binding: 'postgres-wire',
  features: { tls: true, isolation: ['read-committed', 'serializable'], dialect: 'postgresql' } };
const consumer: PortDefinition = { ...provider, id: 'connection', features: { tls: true, isolation: ['read-committed'] } };
const doc: CompositionDocument = { schemaVersion: 1, revision: 0, contracts: [contract], drivers: [],
  modules: [{ id: 'database', name: 'Database', type: 'database', version: '1.0.0', runtime: 'external',
    provides: [provider], requires: [] }], blueprints: [] };

test('valid definitions and directional feature subsets pass', () => {
  expect(validateContractDefinitions(doc)).toEqual([]);
  expect(validatePortCompatibility(provider, consumer, [contract], 'edge')).toEqual([]);
  expect(validatePortCompatibility(consumer, provider, [contract], 'edge').map(d => d.code)).toContain('FEATURE_MISMATCH');
});
test('rejects incompatible contract, binding, version and feature values', () => {
  expect(validatePortCompatibility(provider, { ...consumer, version: '2.0.0', binding: 'other' }, [contract], 'edge').length).toBeGreaterThan(0);
  expect(validatePortCompatibility(provider, { ...consumer, features: { tls: false } }, [contract], 'edge')[0].code).toBe('FEATURE_MISMATCH');
  expect(validatePortCompatibility(provider, { ...consumer, contractId: 'unknown' }, [contract], 'edge').map(d => d.code)).toContain('CONTRACT_UNKNOWN');
});
test('rejects duplicate identifiers and invalid feature definitions', () => {
  const invalid = { ...doc, contracts: [contract, contract], modules: [{ ...doc.modules[0], provides: [provider, provider] }] };
  const codes = validateContractDefinitions(invalid).map(d => d.code);
  expect(codes).toContain('CONTRACT_ID');
  expect(codes).toContain('PORT_DUPLICATE');
  expect(validateContractDefinitions({ ...doc, modules: [{ ...doc.modules[0], provides: [
    { ...provider, features: { tls: 'yes', unknown: true } },
  ] }] }).map(d => d.code)).toContain('FEATURE_TYPE');
  expect(validateContractDefinitions({ ...doc, modules: [{ ...doc.modules[0], provides: [
    { ...provider, features: { tls: true } },
  ] }] }).map(d => d.code)).toContain('FEATURE_MISSING');
  expect(validatePortCompatibility(provider, { ...consumer, features: { dialect: '' } }, [contract], 'edge')
    .map(d => d.code)).toContain('FEATURE_TYPE');
});

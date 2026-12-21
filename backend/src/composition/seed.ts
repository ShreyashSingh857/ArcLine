import { CompositionDocument, PortDefinition } from './types';

// Abstract examples describe capabilities only. They contain no source packages or credentials.
export function exampleComposition(): CompositionDocument {
  const port = (id: string, contractId: string, binding: string, features: PortDefinition['features']): PortDefinition =>
    ({ id, contractId, version: '1.0.0', binding, features });
  const sql = () => port('database', 'sql.postgres.wire', 'postgres-wire', { dialect: 'postgresql', transactions: true });
  const http = () => port('api', 'http.openapi', 'https', { auth: 'bearer-jwt', operations: ['listProducts'] });
  const jwt = () => port('verify', 'identity.jwt', 'in-process', { tokenPurpose: 'access' });
  const oidc = () => port('issuer', 'identity.oidc', 'https', { tokenPurpose: 'access' });
  return {
    schemaVersion: 1, revision: 0,
    contracts: [
      { id: 'sql.postgres', name: 'PostgreSQL pool', version: '1.0.0', bindings: ['postgres-pool'],
        features: { dialect: 'string' }, requiresDriver: false },
      { id: 'sql.postgres.wire', name: 'PostgreSQL wire protocol', version: '1.0.0', bindings: ['postgres-wire'],
        features: { dialect: 'string', transactions: 'boolean' }, requiresDriver: true },
      { id: 'http.openapi', name: 'HTTP API', version: '1.0.0', bindings: ['https'],
        features: { auth: 'string', operations: 'strings' }, requiresDriver: false },
      { id: 'identity.jwt', name: 'Access token verification', version: '1.0.0', bindings: ['in-process'],
        features: { tokenPurpose: 'string' }, requiresDriver: false },
      { id: 'identity.oidc', name: 'Identity issuer', version: '1.0.0', bindings: ['https'],
        features: { tokenPurpose: 'string' }, requiresDriver: false },
    ],
    drivers: [{ id: 'node-prisma-postgres', name: 'Node Prisma PostgreSQL profile', contractId: 'sql.postgres.wire',
      version: '1.0.0', binding: 'postgres-wire', runtime: 'node', dataAccess: 'prisma' }],
    modules: [
      { id: 'database', name: 'Abstract SQL store', type: 'database.relational', version: '1.0.0', runtime: 'external', provides: [sql()], requires: [] },
      { id: 'backend', name: 'Abstract API service', type: 'service.http', version: '1.0.0', runtime: 'node', dataAccess: 'prisma', provides: [http()], requires: [sql(), jwt()] },
      { id: 'frontend', name: 'Abstract web client', type: 'ui.web', version: '1.0.0', runtime: 'node', provides: [], requires: [http()] },
      { id: 'verifier', name: 'Abstract token verifier', type: 'identity', version: '1.0.0', runtime: 'node', provides: [jwt()], requires: [oidc()] },
      { id: 'issuer', name: 'Abstract identity issuer', type: 'identity', version: '1.0.0', runtime: 'external', provides: [oidc()], requires: [] },
    ],
    blueprints: [
      { id: 'storefront', name: 'Storefront example', nodes: [
        { id: 'db', moduleId: 'database', position: { x: 0, y: 0 } },
        { id: 'api', moduleId: 'backend', position: { x: 280, y: 80 } },
        { id: 'web', moduleId: 'frontend', position: { x: 560, y: 80 } },
        { id: 'verify', moduleId: 'verifier', position: { x: 0, y: 200 } },
        { id: 'issuer', moduleId: 'issuer', position: { x: -280, y: 200 } },
      ], edges: [
        { id: 'db-api', source: 'db', sourcePort: 'database', target: 'api', targetPort: 'database' },
        { id: 'verify-api', source: 'verify', sourcePort: 'verify', target: 'api', targetPort: 'verify' },
        { id: 'api-web', source: 'api', sourcePort: 'api', target: 'web', targetPort: 'api' },
        { id: 'issuer-verify', source: 'issuer', sourcePort: 'issuer', target: 'verify', targetPort: 'issuer' },
      ] },
      { id: 'identity-demo', name: 'Identity example', nodes: [
        { id: 'issuer', moduleId: 'issuer', position: { x: 0, y: 0 } },
        { id: 'verify', moduleId: 'verifier', position: { x: 280, y: 0 } },
      ], edges: [{ id: 'issuer-verify', source: 'issuer', sourcePort: 'issuer', target: 'verify', targetPort: 'issuer' }] },
    ],
  };
}

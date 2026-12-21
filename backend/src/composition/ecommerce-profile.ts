import type { CompositionDocument, PortDefinition } from './types';

// Reference profile for the reviewed guest commerce bundle.
export function ecommerceComposition(): CompositionDocument {
  const version = '1.0.0';
  const port = (id: string, contractId: string, binding: string, features: PortDefinition['features'] = {}): PortDefinition =>
    ({ id, contractId, version, binding, features });
  const sql = () => port('database', 'sql.postgres', 'postgres-wire', { dialect: 'postgresql' });
  const catalog = () => port('catalog', 'commerce.catalog', 'http');
  const orders = () => port('orders', 'commerce.orders', 'http');
  return {
    schemaVersion: 1, revision: 0,
    contracts: [
      { id: 'sql.postgres', name: 'PostgreSQL connection', version, bindings: ['postgres-wire'], features: { dialect: 'string' }, requiresDriver: true },
      { id: 'commerce.catalog', name: 'Commerce catalog HTTP', version, bindings: ['http'], features: {}, requiresDriver: false },
      { id: 'commerce.orders', name: 'Commerce orders HTTP', version, bindings: ['http'], features: {}, requiresDriver: false },
    ],
    drivers: [{ id: 'node-pg', name: 'Node PostgreSQL driver', contractId: 'sql.postgres', version,
      binding: 'postgres-wire', runtime: 'node', dataAccess: 'pg' }],
    modules: [
      { id: 'database', name: 'PostgreSQL', type: 'database', version, runtime: 'external', provides: [sql()], requires: [] },
      { id: 'catalog', name: 'Commerce catalog', type: 'service', version, runtime: 'node', dataAccess: 'pg', provides: [catalog()], requires: [sql()] },
      { id: 'orders', name: 'Commerce orders', type: 'service', version, runtime: 'node', dataAccess: 'pg', provides: [orders()], requires: [sql()] },
      { id: 'frontend', name: 'Commerce storefront', type: 'ui', version, runtime: 'node', provides: [], requires: [catalog(), orders()] },
    ],
    blueprints: [{ id: 'storefront', name: 'E-commerce storefront', nodes: [
      { id: 'db', moduleId: 'database', position: { x: 0, y: 100 } },
      { id: 'catalog', moduleId: 'catalog', position: { x: 280, y: 0 } },
      { id: 'orders', moduleId: 'orders', position: { x: 280, y: 200 } },
      { id: 'web', moduleId: 'frontend', position: { x: 560, y: 100 } },
    ], edges: [
      { id: 'db-catalog', source: 'db', sourcePort: 'database', target: 'catalog', targetPort: 'database' },
      { id: 'db-orders', source: 'db', sourcePort: 'database', target: 'orders', targetPort: 'database' },
      { id: 'catalog-web', source: 'catalog', sourcePort: 'catalog', target: 'web', targetPort: 'catalog' },
      { id: 'orders-web', source: 'orders', sourcePort: 'orders', target: 'web', targetPort: 'orders' },
    ] }],
  };
}

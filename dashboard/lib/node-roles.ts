import type { BlueprintNode } from './api.ts';
import { moduleCategory, moduleOrigin, type CatalogModule, type Category } from './catalog.ts';
import { isDashboardImplementation } from './dashboard-node-settings.ts';

type RoleDefinition = { label: string; category: Category; description: string };
export const nodeRoles = {
  dashboard: { label: 'Dashboard', category: 'Interface', description: 'Choose a dashboard implementation' },
  postgresql: { label: 'PostgreSQL database', category: 'Database', description: 'Choose a provider and a schema' },
  'postgresql-connector': { label: 'PostgreSQL connector', category: 'Database', description: 'Connect a backend to PostgreSQL' },
  database: { label: 'Database', category: 'Database', description: 'Choose a database implementation' },
  backend: { label: 'Backend service', category: 'Backend', description: 'Choose an API or service implementation' },
  interface: { label: 'User interface', category: 'Interface', description: 'Choose a web or client implementation' },
  security: { label: 'Security', category: 'Security', description: 'Choose an identity or security implementation' },
  integration: { label: 'Integration', category: 'Integration', description: 'Choose a module that connects to another service' },
  infrastructure: { label: 'Infrastructure', category: 'Infrastructure', description: 'Choose a worker, queue or infrastructure module' },
  other: { label: 'Other module', category: 'Other', description: 'Choose an implementation from another family' },
} as const satisfies Record<string, RoleDefinition>;
export type NodeRole = keyof typeof nodeRoles;

const prefix = 'arcline.role.';
export const roleVersionId = (role: NodeRole) => prefix + role;
const isRole = (value: unknown): value is NodeRole => typeof value === 'string' && Object.hasOwn(nodeRoles, value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function nodeSettings(config: Record<string, unknown>) {
  const settings = isRecord(config.arclineNode) ? config.arclineNode : {};
  return {
    role: isRole(settings.role) ? settings.role : undefined,
    name: typeof settings.name === 'string' ? settings.name.slice(0, 80) : undefined,
  };
}

export function nodeRole(node: Pick<BlueprintNode, 'config' | 'moduleVersionId'>): NodeRole | undefined {
  const fallback = node.moduleVersionId.startsWith(prefix) ? node.moduleVersionId.slice(prefix.length) : undefined;
  return nodeSettings(node.config).role ?? (isRole(fallback) ? fallback : undefined);
}

export function labelNodes(nodes: readonly BlueprintNode[], catalog: readonly CatalogModule[]) {
  const versions = new Map(catalog.map(item => [item.versionId, item]));
  const labels = nodes.map(node => {
    const role = nodeRole(node);
    return nodeSettings(node.config).name?.trim() || (role && nodeRoles[role].label) ||
      versions.get(node.moduleVersionId)?.name || 'Unavailable module';
  });
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  const allocated = new Set(labels);
  const seen = new Map<string, number>();
  return new Map(nodes.map((node, index) => {
    const label = labels[index];
    if (counts.get(label) === 1) return [node.id, label];
    let number = seen.get(label) ?? 0;
    let candidate: string;
    do { candidate = label + ' (' + ++number + ')'; } while (allocated.has(candidate));
    allocated.add(candidate);
    seen.set(label, number);
    return [node.id, candidate];
  }));
}

export function fitsNodeRole(item: CatalogModule, role: NodeRole): boolean {
  if (moduleOrigin(item) !== 'upload' || !item.manifest) return false;
  const { type, provides, requires } = item.manifest;
  const family = type.toLowerCase().split('.')[0];
  const postgres = (port: (typeof provides)[number]) => port.contractId === 'sql.postgres';
  if (role === 'dashboard') return isDashboardImplementation(item);
  if (role === 'postgresql') return family === 'database' && provides.some(postgres);
  if (role === 'postgresql-connector') {
    return /(^|[._-])connector([._-]|$)/.test(type) && provides.some(postgres) && requires.some(postgres);
  }
  return moduleCategory(item) === nodeRoles[role].category;
}

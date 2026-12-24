import type { AbstractModule } from './composition.ts';

export type ModuleManifest = AbstractModule & {
  schemaVersion: 1; entrypoint?: string; kind?: 'function' | 'micro-module' | 'module' | 'composite';
  composition?: { nodes: { id: string; moduleVersionId: string; config?: Record<string, unknown> }[];
    edges: { source: string; sourcePort: string; target: string; targetPort: string }[];
    inputs: { portId: string; nodeId: string; targetPort: string }[];
    outputs: { portId: string; nodeId: string; sourcePort: string }[] };
};
export type CatalogModule = {
  id: string; name: string; versionId: string; version: string; description?: string;
  ownerId?: string; visibility?: 'public' | 'private'; isDemo?: boolean;
  isFixture?: boolean; manifest?: ModuleManifest | null;
};
export const moduleOrigins = {
  upload: 'ModuleHub upload',
  example: 'Design example',
  fixture: 'Development fixture',
  legacy: 'Legacy listing',
} as const;
export type ModuleOrigin = keyof typeof moduleOrigins;

export function moduleOrigin(item: CatalogModule): ModuleOrigin {
  if (item.isFixture) return 'fixture';
  if (item.isDemo) return 'example';
  return item.manifest ? 'upload' : 'legacy';
}

export const categories = ['Database', 'Backend', 'Interface', 'Security', 'Integration', 'Infrastructure', 'Other'] as const;
export type Category = typeof categories[number];
export function latestCatalog(items: CatalogModule[]): CatalogModule[] {
  const latest = new Map<string, CatalogModule>();
  const compare = (a: string, b: string) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    return (x[0] - y[0]) || (x[1] - y[1]) || (x[2] - y[2]);
  };
  for (const item of items) {
    // Manifest IDs come from the publisher and can overlap across accounts.
    const key = item.manifest && item.ownerId
      ? JSON.stringify([item.ownerId, item.manifest.id])
      : JSON.stringify([item.id]);
    const previous = latest.get(key);
    if (!previous || compare(item.version, previous.version) > 0) latest.set(key, item);
  }
  return [...latest.values()];
}
const familyCategories: Partial<Record<string, Category>> = {
  database: 'Database', service: 'Backend', ui: 'Interface', dashboard: 'Interface', identity: 'Security',
  security: 'Security', integration: 'Integration', payment: 'Integration', infrastructure: 'Infrastructure',
};

export function moduleCategory(item: Pick<CatalogModule, 'id' | 'name' | 'manifest'>): Category {
  if (item.manifest) {
    const family = item.manifest.type.split('.')[0];
    return Object.hasOwn(familyCategories, family) ? familyCategories[family] ?? 'Other' : 'Other';
  }
  const text = (item.id + ' ' + item.name).toLowerCase();
  if (/postgres|mysql|mongo|redis|database|storage|demo-db-/.test(text)) return 'Database';
  if (/auth|jwt|oauth|permission|security/.test(text)) return 'Security';
  if (/dashboard|interface|web application|data table|demo-ui-|form/.test(text)) return 'Interface';
  if (/webhook|email|integration/.test(text)) return 'Integration';
  if (/logging|health|infra|queue|worker/.test(text)) return 'Infrastructure';
  if (/api|graphql|websocket|backend/.test(text)) return 'Backend';
  return 'Other';
}
export function filterCatalog<T extends CatalogModule>(items: T[], query: string, category: string, origin: ModuleOrigin | '' = ''): T[] {
  const term = query.trim().toLowerCase();
  return items.filter(item => (!category || moduleCategory(item) === category) &&
    (!origin || moduleOrigin(item) === origin) &&
    [item.name, item.description, moduleCategory(item), item.manifest?.id, item.manifest?.type,
      ...[...(item.manifest?.provides ?? []), ...(item.manifest?.requires ?? [])].map(port => port.contractId)]
      .join(' ').toLowerCase().includes(term));
}

const developmentModules: CatalogModule[] = [
  { id: 'demo-api', name: 'Development REST API', versionId: 'dev-rest-api-1', version: '1.0.0', isFixture: true },
  { id: 'demo-db', name: 'Development PostgreSQL', versionId: 'dev-postgres-1', version: '1.0.0', isFixture: true },
];

export async function fetchCatalog(token: string): Promise<CatalogModule[]> {
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_USE_CATALOG_FIXTURE === 'true') return developmentModules;
  const response = await fetch('/hub-api/modules', { headers: { Authorization: 'Bearer ' + token } });
  if (!response.ok) throw new Error('ModuleHub catalog unavailable.');
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(item => item && typeof item.id === 'string' &&
      typeof item.name === 'string' && typeof item.versionId === 'string' && typeof item.version === 'string')) {
    throw new Error('ModuleHub returned an invalid catalog.');
  }
  return data as CatalogModule[];
}

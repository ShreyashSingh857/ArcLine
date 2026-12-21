export type CatalogModule = { id: string; name: string; versionId: string; version: string; description?: string; isDemo?: boolean; manifest?: { id: string } | null };
export const categories = ['Database', 'Backend', 'Interface', 'Security', 'Integration', 'Infrastructure', 'Other'] as const;
export type Category = typeof categories[number];
export function latestCatalog(items: CatalogModule[]): CatalogModule[] {
  const latest = new Map<string, CatalogModule>();
  const compare = (a: string, b: string) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    return (x[0] - y[0]) || (x[1] - y[1]) || (x[2] - y[2]);
  };
  for (const item of items) {
    const key = item.manifest?.id ?? item.id, previous = latest.get(key);
    if (!previous || compare(item.version, previous.version) > 0) latest.set(key, item);
  }
  return [...latest.values()];
}
export function moduleCategory(item: Pick<CatalogModule, 'id' | 'name'>): Category {
  const text = (item.id + ' ' + item.name).toLowerCase();
  if (/postgres|mysql|mongo|redis|database|storage|demo-db-/.test(text)) return 'Database';
  if (/auth|jwt|oauth|permission|security/.test(text)) return 'Security';
  if (/dashboard|interface|web application|data table|demo-ui-|form/.test(text)) return 'Interface';
  if (/webhook|email|integration/.test(text)) return 'Integration';
  if (/logging|health|infra|queue|worker/.test(text)) return 'Infrastructure';
  if (/api|graphql|websocket|backend/.test(text)) return 'Backend';
  return 'Other';
}
export function filterCatalog(items: CatalogModule[], query: string, category: string): CatalogModule[] {
  const term = query.trim().toLowerCase();
  return items.filter(item => (!category || moduleCategory(item) === category) &&
    (item.name + ' ' + (item.description ?? '') + ' ' + moduleCategory(item)).toLowerCase().includes(term));
}

const developmentModules: CatalogModule[] = [
  { id: 'demo-api', name: 'Development REST API', versionId: 'dev-rest-api-1', version: '1.0.0' },
  { id: 'demo-db', name: 'Development PostgreSQL', versionId: 'dev-postgres-1', version: '1.0.0' },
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

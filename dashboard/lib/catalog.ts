export type CatalogModule = { id: string; name: string; versionId: string; version: string };

const developmentModules: CatalogModule[] = [
  { id: 'demo-api', name: 'Development REST API', versionId: 'dev-rest-api-1', version: '1.0.0' },
  { id: 'demo-db', name: 'Development PostgreSQL', versionId: 'dev-postgres-1', version: '1.0.0' },
];

export async function fetchCatalog(token: string): Promise<CatalogModule[]> {
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_USE_CATALOG_FIXTURE === 'true') return developmentModules;
  const base = (process.env.NEXT_PUBLIC_MODULEHUB_URL || 'http://localhost:3002').replace(/\/$/, '');
  const response = await fetch(base + '/api/modules', { headers: { Authorization: 'Bearer ' + token } });
  if (!response.ok) throw new Error('ModuleHub catalog unavailable.');
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(item => item && typeof item.id === 'string' &&
      typeof item.name === 'string' && typeof item.versionId === 'string' && typeof item.version === 'string')) {
    throw new Error('ModuleHub returned an invalid catalog.');
  }
  return data as CatalogModule[];
}

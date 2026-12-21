import { moduleOrigin, type CatalogModule } from './catalog.ts';

export function isDashboardImplementation(item: CatalogModule): boolean {
  const family = item.manifest?.type.toLowerCase().split('.')[0];
  return moduleOrigin(item) === 'upload' && (family === 'ui' || family === 'dashboard');
}

export function dashboardImplementations(catalog: readonly CatalogModule[]): CatalogModule[] {
  return catalog.filter(isDashboardImplementation).sort((left, right) =>
    left.name.localeCompare(right.name) || right.version.localeCompare(left.version, undefined, { numeric: true })
  );
}

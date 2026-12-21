import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogModule } from '../lib/catalog.ts';
import { dashboardImplementations, isDashboardImplementation } from '../lib/dashboard-node-settings.ts';

function listing(id: string, name: string, type: string, version = '1.0.0'): CatalogModule {
  const versionId = id + '@' + version;
  return {
    id: versionId, versionId, name, version,
    manifest: { id, name, type, version, schemaVersion: 1, runtime: 'node', entrypoint: 'src/index.mjs', provides: [], requires: [] },
  };
}

test('offers published UI and dashboard types, keeping every available version', () => {
  const storefrontV1 = listing('commerce.storefront', 'Commerce storefront', 'ui');
  const storefrontV2 = listing('commerce.storefront', 'Commerce storefront', 'ui', '1.0.10');
  const dashboards = listing('dashboard.custom', 'Dashboard builder', 'dashboard.custom');
  const logs = listing('logs.dashboard', 'Logs dashboard', 'ui.dashboard.logs');

  assert.deepEqual(dashboardImplementations([storefrontV1, logs, dashboards, storefrontV2]), [
    storefrontV2, storefrontV1, dashboards, logs,
  ]);
});

test('excludes modules without usable dashboard metadata regardless of their display names', () => {
  const item = listing('logs.dashboard', 'Logs dashboard', 'ui.dashboard.logs');
  for (const candidate of [
    { ...item, isDemo: true },
    { ...item, isFixture: true },
    { ...item, manifest: null },
    listing('logs.service', 'Logs dashboard', 'service.http'),
    listing('unrelated.type', 'Dashboard', 'ui-custom'),
  ]) assert.equal(isDashboardImplementation(candidate), false);
});

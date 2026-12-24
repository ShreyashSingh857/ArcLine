import type { BlueprintNode } from './api.ts';
import type { CatalogModule } from './catalog.ts';

export function nodeSettings(config: Record<string, unknown>) {
  const raw = config.arclineNode;
  const settings = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  return { name: typeof settings.name === 'string' ? settings.name.slice(0, 80) : undefined };
}

export function labelNodes(nodes: readonly BlueprintNode[], catalog: readonly CatalogModule[]) {
  const versions = new Map(catalog.map(item => [item.versionId, item]));
  const labels = nodes.map(node => nodeSettings(node.config).name?.trim() ||
    versions.get(node.moduleVersionId)?.name || 'Unavailable module');
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  const allocated = new Set(labels), seen = new Map<string, number>();
  return new Map(nodes.map((node, index) => {
    const label = labels[index];
    if (counts.get(label) === 1) return [node.id, label];
    let number = seen.get(label) ?? 0;
    let candidate: string;
    do { candidate = label + ' (' + ++number + ')'; } while (allocated.has(candidate));
    allocated.add(candidate); seen.set(label, number);
    return [node.id, candidate];
  }));
}

import type { LabBlueprint, LabDocument, Port } from './composition.ts';
import type { CatalogModule } from './catalog.ts';

const opaqueReference = /\b(?:sha(?:256|512):[a-f\d]+|(?:id-)?[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}|[a-f\d]{32,})\b/gi;

export function readableDiagnostic(message: string): string {
  return message.replace(opaqueReference, 'the referenced item');
}

export function labNodeNames(
  blueprint: Pick<LabBlueprint, 'nodes'> | undefined,
  modules: Pick<LabDocument, 'modules'>['modules'],
  canvasNodeNames?: ReadonlyMap<string, string>,
): Map<string, string> {
  const moduleNames = new Map(modules.map(module => [module.id, module.name]));
  const names = (blueprint?.nodes ?? []).map(node => {
    const name = canvasNodeNames?.get(node.id)?.trim() || moduleNames.get(node.moduleId)?.trim() || 'Unassigned module';
    return { id: node.id, name };
  });
  const originals = new Set(names.map(node => node.name));
  const occupied = new Set<string>();
  const result = new Map<string, string>();
  for (const node of names) {
    let label = node.name;
    if (occupied.has(label)) {
      let suffix = 2;
      do {
        label = node.name + ' (' + suffix++ + ')';
      } while (originals.has(label) || occupied.has(label));
    }
    occupied.add(label);
    result.set(node.id, label);
  }
  return result;
}

export function labPortName(port: Port, contracts: Pick<LabDocument, 'contracts'>['contracts']): string {
  const contract = contracts.find(item => item.id === port.contractId)?.name ?? readableDiagnostic(port.contractId);
  const readableId = readableDiagnostic(port.id);
  return readableId === port.id ? port.id + ' · ' + contract : contract + ' · ' + readableDiagnostic(port.binding);
}

export function availableBuildVersions(items: CatalogModule[], profileId: string, profileVersion: string | undefined, pinned?: string) {
  return items.filter(item => !!item.manifest && item.manifest.id === profileId &&
    item.manifest.version === profileVersion && (pinned === undefined || item.versionId === pinned));
}

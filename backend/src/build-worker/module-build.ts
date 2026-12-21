import type { AssemblyInput } from './module-assembly';
import { assembleModules } from './module-assembly';
import { initialMigration } from './docker-runner';
import { generateNodePrisma, type GeneratedFile } from '../generation/node-prisma.generator';
import { validateDataModel, type DataModelDefinition } from '../projects/data-model';
import type { ModulePlan } from '../registry/module-plan';
import { generateAdapter, repairAdapter, repairWithRetries, type GeneratedFile as AiFile } from '../ai/adapter-agent';
import { unsealAiConfig } from '../ai/credentials';
import { checkBuild } from '../ai/build-check';

export type ModuleBuildSnapshot = {
  kind: 'module-assembly-v1'; ownerId: string; projectId: string;
  plan: ModulePlan; model: DataModelDefinition; sealed?: string;
};
export function isModuleBuild(value: unknown): value is ModuleBuildSnapshot {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'module-assembly-v1';
}

export async function generateModuleBuild(snapshot: ModuleBuildSnapshot): Promise<{ files: GeneratedFile[]; attempts: number }> {
  const model = validateDataModel(snapshot.model);
  let schema: GeneratedFile | undefined;
  if (model.entities.length) {
    const prisma = generateNodePrisma(model).find(f => f.path === 'prisma/schema.prisma');
    if (!prisma) throw new Error('Data model schema missing');
    schema = { path: 'schema.sql', content: await initialMigration(prisma.content) };
  } else if (snapshot.plan.assembly.modules.some(module => module.manifest.provides.some(port =>
    port.contractId === 'sql.postgres' && port.binding === 'postgres-pool'))) {
    // Providers that load the generated file can start with an unpopulated database.
    schema = { path: 'schema.sql', content: '-- No project schema was selected.\n' };
  }
  const config = snapshot.plan.adapters.length ? unsealAiConfig(snapshot.sealed ?? '', snapshot.ownerId, snapshot.projectId) : undefined;
  const normalize = (files: AiFile[], index: number): AiFile => {
    if (files.length !== 1) throw new Error('One adapter file per connection is required');
    return { path: 'src/adapters/edge-' + index + '.mjs', content: files[0].content };
  };
  const initial: AiFile[] = [];
  for (const [i, task] of snapshot.plan.adapters.entries()) {
    if (!config) throw new Error('AI configuration required');
    initial.push(normalize(await generateAdapter(config, task.request), i));
  }
  let output: GeneratedFile[] = [];
  let attempt = 0;
  const result = await repairWithRetries(initial, async adapters => {
    attempt++;
    const input: AssemblyInput = structuredClone(snapshot.plan.assembly);
    snapshot.plan.adapters.forEach((task, i) => { input.connections[task.edgeIndex].adapter = adapters[i]; });
    output = assembleModules(input);
    if (schema) output.push(schema);
    // Consumers may supply isolated behavioral checks for their required ports.
    const checks: string[] = [];
    for (const [i, edge] of input.connections.entries()) {
      const consumer = input.modules.find(m => m.nodeId === edge.target)!;
      if (!consumer.files.some(f => f.path === 'src/contract-check.mjs')) continue;
      const adapter = edge.adapter ? './adapters/' + i + '.mjs' : undefined;
      checks.push('{ const check = await import(' + JSON.stringify('./modules/' + edge.target + '/src/contract-check.mjs') + '); ' +
        'const adapt = ' + (adapter ? '(await import(' + JSON.stringify(adapter) + ')).adapt' : 'async value => value') + '; ' +
        'await check.checkAdapter({adapt, sourcePort:' + JSON.stringify(edge.sourcePort) + ', targetPort:' + JSON.stringify(edge.targetPort) + '}); }');
    }
    const checked = await checkBuild(output, checks.length ? checks.join('\n') : undefined);
    if (!checked.ok) {
      const diagnostic = checked.output.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(-3000);
      process.stderr.write(JSON.stringify({ event:'module-check-failed', attempt, diagnostic }) + '\n');
    }
    if (checked.ok && checked.lockfile) output.push({ path: 'package-lock.json', content: checked.lockfile });
    return { ok: checked.ok, error: checked.output };
  }, async (files, error, attempt) => {
    if (!config) throw new Error('AI configuration required');
    const repaired: AiFile[] = [];
    for (const [i, file] of files.entries()) {
      const context = JSON.stringify(snapshot.plan.adapters[i].request).slice(0, 6000);
      repaired.push(normalize(await repairAdapter(config, [file], error.slice(0, 5500) + '\nConnection: ' + context, attempt), i));
    }
    return repaired;
  });
  return { files: output, attempts: result.attempts };
}

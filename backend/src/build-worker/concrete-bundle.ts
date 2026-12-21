import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
import { parseComposition } from '../composition/format';
import { validateComposition } from '../composition/validate';
import { ecommerceComposition } from '../composition/ecommerce-profile';
import { GeneratedFile } from '../generation/node-prisma.generator';
import { ecommerceFileHashes } from './ecommerce-file-hashes';

export type ConcreteSnapshot = {
  kind: 'ecommerce-node-v1'; blueprintId: string; digest: string; document: unknown;
};

export function concreteSnapshot(input: unknown, blueprintId: string): ConcreteSnapshot {
  const document = parseComposition(input);
  const result = validateComposition(document, blueprintId);
  if (!result.plan) throw new Error('Composition is invalid');
  const blueprint = result.plan.snapshot.blueprints[0];
  const reference = ecommerceComposition().blueprints.find(b => b.id === 'storefront')!;
  // Compare the resolved graph and its definitions to the supported bundle profile.
  const signature = (b: typeof blueprint) => JSON.stringify({
    nodes: b.nodes.map(n => [n.id, n.moduleId]).sort(),
    edges: b.edges.map(e => [e.source, e.sourcePort, e.target, e.targetPort, e.driverId ?? '']).sort(),
  });
  if (signature(blueprint) !== signature(reference)) throw new Error('Select the supported ecommerce graph');
  const seed = ecommerceComposition();
  for (const key of ['modules', 'contracts', 'drivers'] as const) {
    for (const item of result.plan.snapshot[key]) {
      const expected = seed[key].find(x => x.id === item.id);
      if (!expected || !isDeepStrictEqual(item, expected)) throw new Error('Unsupported concrete profile definition');
    }
  }
  return { kind: 'ecommerce-node-v1', blueprintId, digest: result.plan.digest, document: result.plan.snapshot };
}

export function isConcreteSnapshot(value: unknown): value is ConcreteSnapshot {
  return !!value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'ecommerce-node-v1';
}

export async function generateConcreteFiles(snapshot: ConcreteSnapshot): Promise<GeneratedFile[]> {
  const checked = concreteSnapshot(snapshot.document, snapshot.blueprintId);
  if (checked.digest !== snapshot.digest) throw new Error('Concrete build digest mismatch');
  const root = resolve(__dirname, '../../../.local-modules/ecommerce');
  if (!Object.keys(ecommerceFileHashes).length) throw new Error('Local ecommerce bundle is not pinned');
  const files: GeneratedFile[] = [];
  for (const [path, hash] of Object.entries(ecommerceFileHashes)) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').some(p => !p || p === '..' || p === '.'))
      throw new Error('Invalid pinned path');
    const full = resolve(root, path);
    const actualRoot = await realpath(root);
    const actual = await realpath(full);
    const rel = relative(actualRoot, actual);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error('Invalid bundle path');
    const bytes = await readFile(actual);
    if (bytes.length > 2 * 1024 * 1024 || createHash('sha256').update(bytes).digest('hex') !== hash)
      throw new Error('Local bundle integrity check failed');
    files.push({ path, content: bytes.toString('utf8') });
  }
  return files;
}

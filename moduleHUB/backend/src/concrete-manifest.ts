import { BadRequestException } from '@nestjs/common';
import { readZipFiles } from './zip-files';

export interface ModulePort { id: string; contractId: string; version: string; binding: string; features: Record<string, string | number | boolean | string[]> }
export type ModuleKind = 'function' | 'micro-module' | 'module' | 'composite';
export interface Composition {
  nodes: { id: string; moduleVersionId: string; config?: Record<string, unknown> }[];
  edges: { source: string; sourcePort: string; target: string; targetPort: string }[];
  inputs: { portId: string; nodeId: string; targetPort: string }[];
  outputs: { portId: string; nodeId: string; sourcePort: string }[];
}
export interface ConcreteManifest { schemaVersion: 1; id: string; name: string; version: string; runtime: 'node'; type: string; kind?: ModuleKind; composition?: Composition; dataAccess?: string; entrypoint?: string; provides: ModulePort[]; requires: ModulePort[] }
const invalid = (): never => { throw new BadRequestException('Invalid concrete module manifest'); };
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(v) && !['constructor','prototype','__proto__'].includes(v);
const version = (v: unknown): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
function ports(value: unknown): ModulePort[] {
  if (!Array.isArray(value) || value.length > 64) return invalid();
  const result = value.map(raw => {
    const p = obj(raw), features = obj(p.features);
    if (!id(p.id) || !id(p.contractId) || !version(p.version) || !id(p.binding) || Object.keys(features).length > 64) return invalid();
    for (const [key, v] of Object.entries(features)) {
      if (!id(key) || !(typeof v === 'boolean' || typeof v === 'string' && v.length <= 200 ||
        typeof v === 'number' && Number.isFinite(v) || Array.isArray(v) && v.length <= 100 && v.every(x => typeof x === 'string' && x.length <= 200))) return invalid();
    }
    return { id: p.id, contractId: p.contractId, version: p.version, binding: p.binding, features: features as ModulePort['features'] };
  });
  if (new Set(result.map(p => p.id)).size !== result.length) return invalid();
  return result;
}

function composition(raw: unknown, provides: ModulePort[], requires: ModulePort[]): Composition {
  const c = obj(raw);
  const list = (v: unknown): Record<string, unknown>[] => {
    if (!Array.isArray(v) || v.length > 256) return invalid();
    return v.map(obj);
  };
  const nodes = list(c.nodes).map(n => {
    if (!id(n.id) || !id(n.moduleVersionId)) return invalid();
    if (n.config !== undefined && JSON.stringify(obj(n.config)).length > 16384) return invalid();
    return { id: n.id, moduleVersionId: n.moduleVersionId, ...(n.config !== undefined ? { config: obj(n.config) } : {}) };
  });
  const ids = new Set(nodes.map(n => n.id));
  if (!nodes.length || ids.size !== nodes.length) return invalid();
  const edges = list(c.edges).map(e => {
    if (!id(e.source) || !ids.has(e.source) || !id(e.target) || !ids.has(e.target) || e.source === e.target ||
        !id(e.sourcePort) || !id(e.targetPort)) return invalid();
    return { source: e.source, sourcePort: e.sourcePort, target: e.target, targetPort: e.targetPort };
  });
  const inputs = list(c.inputs).map(i => {
    if (!id(i.portId) || !requires.some(p => p.id === i.portId) || !id(i.nodeId) || !ids.has(i.nodeId) || !id(i.targetPort)) return invalid();
    return { portId: i.portId, nodeId: i.nodeId, targetPort: i.targetPort };
  });
  const outputs = list(c.outputs).map(o => {
    if (!id(o.portId) || !provides.some(p => p.id === o.portId) || !id(o.nodeId) || !ids.has(o.nodeId) || !id(o.sourcePort)) return invalid();
    return { portId: o.portId, nodeId: o.nodeId, sourcePort: o.sourcePort };
  });
  if (new Set(inputs.map(i => i.portId)).size !== inputs.length ||
      new Set(outputs.map(o => o.portId)).size !== outputs.length ||
      new Set([...edges.map(e => e.target + ':' + e.targetPort), ...inputs.map(i => i.nodeId + ':' + i.targetPort)]).size !== edges.length + inputs.length) return invalid();
  const visiting = new Set<string>(), done = new Set<string>();
  const visit = (node: string): void => {
    if (visiting.has(node)) return invalid();
    if (done.has(node)) return;
    visiting.add(node);
    for (const edge of edges.filter(e => e.source === node)) visit(edge.target);
    visiting.delete(node); done.add(node);
  };
  nodes.forEach(n => visit(n.id));
  return { nodes, edges, inputs, outputs };
}

export function validateConcreteArchive(zip: Buffer): ConcreteManifest {
  const files = readZipFiles(zip);
  const bytes = files.get('arc-module.json');
  if (!bytes) throw new BadRequestException('Root arc-module.json required');
  let raw: unknown;
  try { raw = JSON.parse(bytes.toString('utf8')); } catch { return invalid(); }
  const m = obj(raw);
  if (m.schemaVersion !== 1 || !id(m.id) || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 120 ||
      !version(m.version) || m.runtime !== 'node' || !id(m.type) || (m.dataAccess !== undefined && !id(m.dataAccess))) return invalid();
  if (m.kind !== 'composite' || m.entrypoint !== undefined) {
    if (typeof m.entrypoint !== 'string' || !/^src\/[a-zA-Z0-9_/-]+\.mjs$/.test(m.entrypoint) ||
        m.entrypoint.split('/').some(p => !p || p === '..' || p === '.')) return invalid();
    if (!files.get(m.entrypoint)?.length) throw new BadRequestException('Module entrypoint missing or empty');
  }
  if (m.kind !== undefined && !['function', 'micro-module', 'module', 'composite'].includes(m.kind as string)) return invalid();
  if ((m.kind === 'composite') !== (m.composition !== undefined)) return invalid();
  const provided = ports(m.provides), required = ports(m.requires);
  return { schemaVersion: 1, id: m.id, name: m.name, version: m.version, runtime: 'node', type: m.type,
    ...(m.kind ? { kind: m.kind as ModuleKind } : {}),
    ...(m.kind === 'composite' ? { composition: composition(m.composition, provided, required) } : {}),
    ...(m.dataAccess ? { dataAccess: m.dataAccess as string } : {}), ...(m.entrypoint ? { entrypoint: m.entrypoint as string } : {}),
    provides: provided, requires: required };
}

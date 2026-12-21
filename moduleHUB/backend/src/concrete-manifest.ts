import { BadRequestException } from '@nestjs/common';
import { readZipFiles } from './zip-files';

export interface ModulePort { id: string; contractId: string; version: string; binding: string; features: Record<string, string | number | boolean | string[]> }
export interface ConcreteManifest { schemaVersion: 1; id: string; name: string; version: string; runtime: 'node'; type: string; dataAccess?: string; entrypoint: string; provides: ModulePort[]; requires: ModulePort[] }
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

export function validateConcreteArchive(zip: Buffer): ConcreteManifest {
  const files = readZipFiles(zip);
  const bytes = files.get('arc-module.json');
  if (!bytes) throw new BadRequestException('Root arc-module.json required');
  let raw: unknown;
  try { raw = JSON.parse(bytes.toString('utf8')); } catch { return invalid(); }
  const m = obj(raw);
  if (m.schemaVersion !== 1 || !id(m.id) || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 120 ||
      !version(m.version) || m.runtime !== 'node' || !id(m.type) || (m.dataAccess !== undefined && !id(m.dataAccess)) || typeof m.entrypoint !== 'string' ||
      !/^src\/[a-zA-Z0-9_/-]+\.mjs$/.test(m.entrypoint) || m.entrypoint.split('/').some(p => !p || p === '..' || p === '.') ) return invalid();
  if (!files.get(m.entrypoint)?.length) throw new BadRequestException('Module entrypoint missing or empty');
  return { schemaVersion: 1, id: m.id, name: m.name, version: m.version, runtime: 'node', type: m.type,
    ...(m.dataAccess ? { dataAccess: m.dataAccess as string } : {}), entrypoint: m.entrypoint,
    provides: ports(m.provides), requires: ports(m.requires) };
}

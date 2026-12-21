import { CompositionDocument } from './types';

export class CompositionFormatError extends Error {}
type RecordValue = Record<string, unknown>;
const fail = (path: string): never => { throw new CompositionFormatError('Invalid composition at ' + path); };
const object = (v: unknown, path: string, keys?: string[]): RecordValue => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(path);
  const value = v as RecordValue;
  if (keys && Object.keys(value).some(key => !keys.includes(key))) return fail(path);
  return value;
};
const string = (v: unknown, path: string, max = 200): void => {
  if (typeof v !== 'string' || !v.length || v.length > max) fail(path);
};
const identifier = (v: unknown, path: string): void => {
  string(v, path, 100);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v as string) || ['constructor', 'prototype', '__proto__'].includes(v as string)) fail(path);
};
const list = (v: unknown, path: string, max: number, item: (v: unknown, path: string) => void): void => {
  if (!Array.isArray(v) || v.length > max) return fail(path);
  v.forEach((entry, index) => item(entry, path + '[' + index + ']'));
};
const feature = (v: unknown, path: string): void => {
  if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return;
  if (typeof v === 'string' && v.length <= 200) return;
  if (Array.isArray(v)) return list(v, path, 64, (item, p) => string(item, p));
  fail(path);
};
const record = (v: unknown, path: string, item: (v: unknown, path: string) => void): void => {
  const value = object(v, path);
  if (Object.keys(value).length > 32) fail(path);
  for (const [key, entry] of Object.entries(value)) { identifier(key, path); item(entry, path + '.' + key); }
};
function contract(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'name', 'version', 'bindings', 'features', 'requiresDriver']);
  identifier(o.id, path + '.id'); string(o.name, path + '.name'); string(o.version, path + '.version');
  list(o.bindings, path + '.bindings', 32, identifier);
  record(o.features, path + '.features', (t, p) => { if (!['string', 'number', 'boolean', 'strings'].includes(t as string)) fail(p); });
  if (typeof o.requiresDriver !== 'boolean') fail(path + '.requiresDriver');
}
function port(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'contractId', 'version', 'binding', 'features']);
  for (const key of ['id', 'contractId', 'binding']) identifier(o[key], path + '.' + key);
  string(o.version, path + '.version'); record(o.features, path + '.features', feature);
}
function moduleDefinition(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'name', 'type', 'version', 'runtime', 'dataAccess', 'provides', 'requires']);
  for (const key of ['id', 'type', 'runtime']) identifier(o[key], path + '.' + key);
  string(o.name, path + '.name'); string(o.version, path + '.version');
  if (o.dataAccess !== undefined) identifier(o.dataAccess, path + '.dataAccess');
  list(o.provides, path + '.provides', 64, port); list(o.requires, path + '.requires', 64, port);
}
function driver(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'name', 'contractId', 'version', 'binding', 'runtime', 'dataAccess']);
  for (const key of ['id', 'contractId', 'binding', 'runtime']) identifier(o[key], path + '.' + key);
  string(o.name, path + '.name'); string(o.version, path + '.version');
  if (o.dataAccess !== undefined) identifier(o.dataAccess, path + '.dataAccess');
}
function node(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'moduleId', 'position']);
  identifier(o.id, path + '.id'); identifier(o.moduleId, path + '.moduleId');
  const pos = object(o.position, path + '.position', ['x', 'y']);
  for (const key of ['x', 'y']) if (typeof pos[key] !== 'number' || !Number.isFinite(pos[key]) || Math.abs(pos[key] as number) > 1e6) fail(path + '.position');
}
function edge(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'source', 'sourcePort', 'target', 'targetPort', 'driverId']);
  for (const key of ['id', 'source', 'sourcePort', 'target', 'targetPort']) identifier(o[key], path + '.' + key);
  if (o.driverId !== undefined) identifier(o.driverId, path + '.driverId');
}
function blueprint(v: unknown, path: string): void {
  const o = object(v, path, ['id', 'name', 'nodes', 'edges']);
  identifier(o.id, path + '.id'); string(o.name, path + '.name');
  list(o.nodes, path + '.nodes', 1000, node); list(o.edges, path + '.edges', 2000, edge);
}

// Check the wire format before any semantic validation or database write.
export function parseComposition(value: unknown): CompositionDocument {
  const o = object(value, 'document', ['schemaVersion', 'revision', 'contracts', 'drivers', 'modules', 'blueprints']);
  if (o.schemaVersion !== 1 || !Number.isSafeInteger(o.revision) || (o.revision as number) < 0 || (o.revision as number) >= 2147483647) fail('version or revision');
  list(o.contracts, 'contracts', 100, contract); list(o.drivers, 'drivers', 200, driver);
  list(o.modules, 'modules', 200, moduleDefinition); // Reserve space for the editor canvas alongside the existing 30 lab drafts.
  list(o.blueprints, 'blueprints', 31, blueprint);
  if ((o.blueprints as RecordValue[]).filter(b => b.id !== 'arcline.saved-canvas').length > 30) fail('blueprints');
  return o as unknown as CompositionDocument;
}

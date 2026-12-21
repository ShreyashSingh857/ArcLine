import { BadRequestException, InternalServerErrorException } from '@nestjs/common';

export const DATA_OPERATIONS = ['list', 'read', 'create', 'update', 'delete'] as const;
export const DATA_FIELD_TYPES = ['string', 'integer', 'decimal', 'boolean', 'datetime', 'uuid', 'enum'] as const;
export type DataOperation = typeof DATA_OPERATIONS[number];
export type DataFieldType = typeof DATA_FIELD_TYPES[number];
export interface DataField { id: string; name: string; type: DataFieldType; required: boolean; unique: boolean; values?: string[] }
export type DataAccess = 'deny' | 'authenticated' | 'public';
export interface DataEntity { id: string; name: string; fields: DataField[]; operations: DataOperation[]; authEnabled: boolean; access: Record<DataOperation, DataAccess> }
export interface DataRelationship {
  id: string; sourceEntityId: string; sourceFieldId: string; targetEntityId: string; targetFieldId: string;
  onDelete: 'restrict' | 'cascade' | 'setNull';
}
export interface DataModelDefinition { schemaVersion: 1; entities: DataEntity[]; relationships: DataRelationship[] }
export const emptyDataModel = (): DataModelDefinition => ({ schemaVersion: 1, entities: [], relationships: [] });

type Obj = Record<string, unknown>;
function fail(message: string): never { throw new BadRequestException(message); }
function obj(value: unknown, keys: string[]): Obj {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Expected an object');
  const o = value as Obj;
  if (Object.keys(o).some(k => !keys.includes(k))) return fail('Unknown data model property');
  return o;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) return fail('Invalid or oversized data model list');
  return value;
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) return fail('Invalid stable ID');
  return value;
}
function name(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(value) ||
      ['constructor', 'prototype', '__proto__', 'prisma', 'string', 'int', 'boolean', 'decimal', 'datetime', 'json', 'bytes', 'bigint'].includes(value.toLowerCase())) {
    return fail('Invalid or reserved identifier');
  }
  return value;
}
function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') return fail('Expected a boolean');
  return value;
}
// Reject names that would collide after conversion to SQL or TypeScript identifiers.
function normalized(value: string): string {
  return value.replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .split('_').filter(Boolean).join('_').toLowerCase();
}
function uniqueNames(items: { id: string; name: string }[]) {
  if (new Set(items.map(i => i.id)).size !== items.length ||
      new Set(items.map(i => normalized(i.name))).size !== items.length) return fail('Duplicate IDs or normalized names');
}
export function validateDataModel(value: unknown): DataModelDefinition {
  const model = obj(value, ['schemaVersion', 'entities', 'relationships']);
  if (model.schemaVersion !== 1) return fail('Unsupported data model schema version');
  const entities = array(model.entities, 100).map(raw => {
    const e = obj(raw, ['id', 'name', 'fields', 'operations', 'authEnabled', 'access']);
    const fields = array(e.fields, 200).map(rawField => {
      const f = obj(rawField, ['id', 'name', 'type', 'required', 'unique', 'values']);
      if (!DATA_FIELD_TYPES.includes(f.type as DataFieldType)) return fail('Unsupported field type');
      if (f.type === 'enum' ? !validChoices(f.values) : f.values !== undefined)
        return fail('Only enums accept values. Supply 1–100 distinct identifiers.');
      return { ...(f.type === 'enum' ? { values: f.values as string[] } : {}), id: id(f.id), name: name(f.name), type: f.type as DataFieldType, required: bool(f.required), unique: bool(f.unique) };
    });
    uniqueNames(fields);
    if (fields.some(f => /^arc_(id|relation|back)(_|$)/.test(normalized(f.name)) ||
      /^arc_(relation|back)/.test(normalized(f.name)))) return fail('Reserved generated field name');
    const operations = e.operations === undefined ? [...DATA_OPERATIONS] : array(e.operations, 5);
    if (operations.some(op => !DATA_OPERATIONS.includes(op as DataOperation)) ||
        new Set(operations).size !== operations.length) return fail('Invalid operations');
    const authEnabled = e.authEnabled === undefined ? true : bool(e.authEnabled);
    const supplied = e.access === undefined ? {} : obj(e.access, [...DATA_OPERATIONS]);
    const access = Object.fromEntries(DATA_OPERATIONS.map(op => {
      const policy = supplied[op] === undefined ? 'deny' : supplied[op];
      if (!['deny', 'authenticated', 'public'].includes(policy as string) || (policy === 'authenticated' && !authEnabled)) {
        return fail('Invalid access policy or authentication disabled');
      }
      return [op, policy];
    })) as Record<DataOperation, DataAccess>;
    return { id: id(e.id), name: name(e.name), fields, operations: operations as DataOperation[],
      authEnabled, access };
  });
  uniqueNames(entities);
  const sources = new Set<string>();
  const relationships = array(model.relationships, 1000).map(raw => {
    const r = obj(raw, ['id', 'sourceEntityId', 'sourceFieldId', 'targetEntityId', 'targetFieldId', 'onDelete']);
    const rel = { id: id(r.id), sourceEntityId: id(r.sourceEntityId), sourceFieldId: id(r.sourceFieldId),
      targetEntityId: id(r.targetEntityId), targetFieldId: id(r.targetFieldId), onDelete: r.onDelete as DataRelationship['onDelete'] };
    if (!['restrict', 'cascade', 'setNull'].includes(rel.onDelete)) return fail('Invalid delete rule');
    const source = entities.find(e => e.id === rel.sourceEntityId)?.fields.find(f => f.id === rel.sourceFieldId);
    const target = entities.find(e => e.id === rel.targetEntityId)?.fields.find(f => f.id === rel.targetFieldId);
    if (!source || !target || !target.unique || source.type === 'enum' || source.type !== target.type || (rel.onDelete === 'setNull' && source.required)) {
      return fail('Invalid relationship fields or delete rule');
    }
    const sourceKey = JSON.stringify([rel.sourceEntityId, rel.sourceFieldId]);
    if (sources.has(sourceKey)) return fail('Duplicate relationship source');
    sources.add(sourceKey);
    return rel;
  });
  if (new Set(relationships.map(r => r.id)).size !== relationships.length) return fail('Duplicate relationship IDs');
  return { schemaVersion: 1, entities, relationships };
}
export function readDataModel(value: unknown): DataModelDefinition {
  try { return validateDataModel(value); }
  catch { throw new InternalServerErrorException('Unsupported or invalid stored data model'); }
}

export function validChoices(values: unknown): values is string[] {
  return Array.isArray(values) && values.length > 0 && values.length <= 100 &&
    values.every(v => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(v)) &&
    new Set(values.map(v => v.toLowerCase())).size === values.length;
}

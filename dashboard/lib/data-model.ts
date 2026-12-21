export const fieldTypes = ['string', 'integer', 'decimal', 'boolean', 'datetime', 'uuid', 'enum'] as const;
export const operations = ['list', 'read', 'create', 'update', 'delete'] as const;
export const deleteRules = ['restrict', 'cascade', 'setNull'] as const;
export type FieldType = typeof fieldTypes[number];
export type Operation = typeof operations[number];
export const accessModes = ['deny', 'authenticated', 'public'] as const;
export type AccessMode = typeof accessModes[number];
export type DeleteRule = typeof deleteRules[number];
export type ModelField = { id: string; name: string; type: FieldType; required: boolean; unique: boolean; values?: string[] };
export type ModelEntity = { id: string; name: string; fields: ModelField[]; operations: Operation[]; authEnabled: boolean; access?: Partial<Record<Operation, AccessMode>> };
export type ModelRelationship = { id: string; sourceEntityId: string; sourceFieldId: string; targetEntityId: string; targetFieldId: string; onDelete: DeleteRule };
export type DataModel = { schemaVersion: 1; revision: number; entities: ModelEntity[]; relationships: ModelRelationship[] };

export function newEntity(id: string, name: string): ModelEntity {
  return { id, name, fields: [], operations: [...operations], authEnabled: true,
    access: { list: 'deny', read: 'deny', create: 'deny', update: 'deny', delete: 'deny' } };
}

export function removeEntity(model: DataModel, id: string): DataModel {
  return { ...model, entities: model.entities.filter(e => e.id !== id),
    relationships: model.relationships.filter(r => r.sourceEntityId !== id && r.targetEntityId !== id) };
}

export function removeField(model: DataModel, entityId: string, fieldId: string): DataModel {
  return { ...model, entities: model.entities.map(e => e.id === entityId ? { ...e, fields: e.fields.filter(f => f.id !== fieldId) } : e),
    relationships: model.relationships.filter(r => !(r.sourceEntityId === entityId && r.sourceFieldId === fieldId) && !(r.targetEntityId === entityId && r.targetFieldId === fieldId)) };
}

export function validateModel(model: DataModel): string[] {
  const errors: string[] = [];
  const identifier = /^[A-Za-z][A-Za-z0-9_]{0,62}$/;
  const reserved = new Set(['constructor', 'prototype', 'prisma', 'string', 'int', 'boolean', 'decimal', 'datetime', 'json', 'bytes', 'bigint']);
  const checkNames = (items: { name: string }[], scope: string) => {
    const seen = new Set<string>();
    for (const item of items) {
      if (!identifier.test(item.name) || reserved.has(item.name.toLowerCase())) errors.push(scope + ': use a non-reserved identifier of up to 63 characters.');
      const key = item.name.toLowerCase().replace(/_/g, '');
      if (seen.has(key)) errors.push(scope + ': names must be distinct after normalization.');
      seen.add(key);
    }
  };
  checkNames(model.entities, 'Entities');
  for (const entity of model.entities) {
    for (const f of entity.fields) if (f.type === 'enum' && !validChoices(f.values))
      errors.push(entity.name + '.' + f.name + ' needs 1–100 distinct choices. Start each with a letter and use up to 63 letters, digits or underscores.');
    checkNames(entity.fields, entity.name || 'Fields');
    if (entity.fields.some(f => /^arc(id|relation|back)/i.test(f.name.replace(/_/g, ''))))
      errors.push(entity.name + ': fields beginning with arcId, arcRelation or arcBack are reserved.');
    if (!entity.authEnabled && entity.operations.some(op => entity.access?.[op] === 'authenticated'))
      errors.push('Authenticated access requires JWT authentication.');
  }
  for (const r of model.relationships) {
    const source = model.entities.find(e => e.id === r.sourceEntityId)?.fields.find(f => f.id === r.sourceFieldId);
    const target = model.entities.find(e => e.id === r.targetEntityId)?.fields.find(f => f.id === r.targetFieldId);
    if (!source || !target || source.type === 'enum' || source.type !== target.type || !target.unique || (r.onDelete === 'setNull' && source.required))
      errors.push('Relationship requires matching non-enum fields, a unique target and a nullable source for setNull.');
  }
  return errors;
}

function validChoices(values: unknown): values is string[] {
  return Array.isArray(values) && values.length > 0 && values.length <= 100 &&
    values.every(v => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(v)) &&
    new Set(values.map(v => v.toLowerCase())).size === values.length;
}

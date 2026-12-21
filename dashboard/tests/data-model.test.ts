import test from 'node:test';
import assert from 'node:assert/strict';
import { newEntity, removeEntity, removeField, validateModel, operations, type DataModel } from '../lib/data-model.ts';

function fixture(): DataModel {
  return { schemaVersion: 1, revision: 0, entities: [
    { ...newEntity('a', 'Order'), fields: [{ id: 'af', name: 'productId', type: 'uuid', required: false, unique: false }] },
    { ...newEntity('b', 'Product'), fields: [{ id: 'bf', name: 'id', type: 'uuid', required: true, unique: true }] },
  ], relationships: [{ id: 'r', sourceEntityId: 'a', sourceFieldId: 'af', targetEntityId: 'b', targetFieldId: 'bf', onDelete: 'setNull' }] };
}

test('new entities enable JWT and all operations', () => {
  assert.equal(newEntity('a', 'Order').authEnabled, true);
  assert.deepEqual(newEntity('a', 'Order').operations, [...operations]);
  assert.equal(newEntity('a', 'Order').access?.list, 'deny');
});

test('authenticated access requires JWT', () => {
  const model = fixture();
  model.entities[0].authEnabled = false;
  model.entities[0].access = { list: 'authenticated' };
  assert.ok(validateModel(model).some(error => error.includes('JWT')));
});

test('removing entities and fields removes related links', () => {
  assert.equal(removeEntity(fixture(), 'b').relationships.length, 0);
  assert.equal(removeField(fixture(), 'a', 'af').relationships.length, 0);
  assert.equal(fixture().relationships.length, 1);
});

test('validates relationship types, nullability and names', () => {
  const model = fixture();
  assert.deepEqual(validateModel(model), []);
  model.entities[0].fields[0].required = true;
  assert.ok(validateModel(model).length);
  model.entities[0].fields[0].required = false;
  model.entities.push(newEntity('c', 'pro_duct'));
  assert.ok(validateModel(model).some(e => e.includes('normalization')));
});

test('rejects identifiers that cannot be generated safely', () => {
  const model = fixture();
  model.entities[0].fields[0].name = 'arcId';
  model.entities[1].name = 'Prisma';
  assert.ok(validateModel(model).some(error => error.includes('reserved')));
  model.entities[1].name = 'A'.repeat(64);
  assert.ok(validateModel(model).some(error => error.includes('63')));
});

test('enum choices require distinct identifiers', () => {
  const model = fixture();
  model.relationships = [];
  const field = model.entities[0].fields[0];
  field.type = 'enum';
  for (const values of [[], ['A', 'a'], [''], ['BAD VALUE']]) {
    field.values = values;
    assert.ok(validateModel(model).length);
  }
  field.values = ['BOOKS', 'ART'];
  assert.deepEqual(validateModel(model), []);
});

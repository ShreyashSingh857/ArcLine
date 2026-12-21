import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { emptyDataModel, readDataModel, validateDataModel } from './data-model';

const field = (id: string, type = 'uuid', unique = true, required = true) => ({ id, name: id, type, unique, required });
const entity = (id: string, fields = [field('id')]) => ({ id, name: id, fields });

describe('data model v1', () => {
  it('defaults to JWT and denies every operation until configured', () => {
    const result = validateDataModel({ schemaVersion: 1, entities: [entity('Product')], relationships: [] });
    expect(result.entities[0].authEnabled).toBe(true);
    expect(result.entities[0].access).toEqual({ list: 'deny', read: 'deny', create: 'deny', update: 'deny', delete: 'deny' });
  });
  it('requires explicit public access and rejects authenticated access without JWT', () => {
    const model = { schemaVersion: 1, entities: [{ ...entity('Product'), authEnabled: false, access: { read: 'public' } }], relationships: [] };
    expect(validateDataModel(model).entities[0].access.read).toBe('public');
    model.entities[0].access.read = 'authenticated';
    expect(() => validateDataModel(model)).toThrow(BadRequestException);
  });
  it('rejects normalized name collisions', () => {
    expect(() => validateDataModel({ schemaVersion: 1, entities: [entity('HTTPServer'), entity('http_server')], relationships: [] })).toThrow(BadRequestException);
  });
  it('validates foreign key types, uniqueness and nullability', () => {
    const model = { schemaVersion: 1, entities: [entity('Order', [field('productId', 'uuid', false, false)]), entity('Product')],
      relationships: [{ id: 'rel', sourceEntityId: 'Order', sourceFieldId: 'productId', targetEntityId: 'Product', targetFieldId: 'id', onDelete: 'setNull' }] };
    expect(validateDataModel(model).relationships).toHaveLength(1);
    model.entities[1].fields[0].unique = false;
    expect(() => validateDataModel(model)).toThrow(BadRequestException);
  });
  it('rejects unsupported stored versions and oversized models', () => {
    expect(readDataModel(emptyDataModel())).toEqual(emptyDataModel());
    expect(() => readDataModel({ schemaVersion: 2 })).toThrow(InternalServerErrorException);
    expect(() => validateDataModel({ schemaVersion: 1, entities: Array(101).fill({}), relationships: [] })).toThrow(BadRequestException);
  });
});

it('round trips enum values and rejects malformed lists', () => {
  const input = (values: unknown) => ({ schemaVersion: 1, relationships: [],
    entities: [entity('Product', [{ ...field('category', 'enum', false), values } as ReturnType<typeof field>])] });
  expect(validateDataModel(input(['BOOKS', 'ART'])).entities[0].fields[0].values).toEqual(['BOOKS', 'ART']);
  for (const values of [undefined, [], [''], ['A', 'a'], [1], ['123'], ['X'.repeat(64)]])
    expect(() => validateDataModel(input(values))).toThrow(BadRequestException);
});

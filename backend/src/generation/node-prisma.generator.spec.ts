import { generateNodePrisma } from './node-prisma.generator';
import type { DataModelDefinition, DataEntity } from '../projects/data-model';

const entity = (id: string, name: string): DataEntity => ({
  id, name, authEnabled: true, operations: ['list', 'read', 'create', 'update', 'delete'],
  access: { list: 'deny', read: 'authenticated', create: 'deny', update: 'deny', delete: 'deny' },
  fields: [{ id: 'code', name: 'code', type: 'string', required: true, unique: true }],
});
const model = (): DataModelDefinition => ({ schemaVersion: 1, entities: [entity('p', 'Product')], relationships: [] });
const file = (m: DataModelDefinition, path: string) => generateNodePrisma(m).find(f => f.path === path)!.content;

describe('Node Prisma generation', () => {
  it('pins compatible Nest packages and the scoped Prisma security override', () => {
    const pkg = JSON.parse(file(model(), 'package.json'));
    expect(pkg.dependencies['@nestjs/common']).toBe('11.2.14');
    expect(pkg.dependencies['@nestjs/core']).toBe('11.2.14');
    expect(pkg.dependencies['@nestjs/platform-express']).toBe('11.2.14');
    expect(pkg.overrides['@prisma/config'].effect).toBe('3.22.1');
    expect(pkg.overrides.prisma.mysql2).toBe('3.25.0');
  });
  it('is deterministic and includes explicit JWT and access checks', () => {
    const m = model();
    expect(generateNodePrisma(m)).toEqual(generateNodePrisma(m));
    const app = file(m, 'src/app.module.ts');
    expect(app).toContain('jwtVerify');
    expect(app).toContain('JWT_ISSUER');
    expect(app).toContain("if (access !== 'public' && access !== 'authenticated') throw new ForbiddenException()");
    expect(app).toContain("if (access === 'authenticated') {\n      if (!entity.authEnabled) throw new ForbiddenException()");
    expect(app).not.toContain('if (entity.authEnabled) {');
    expect(app).toContain('"list": "deny"');
    expect(file(m, 'prisma/schema.prisma')).toContain('code String @unique');
  });
  it('generates relation fields and referential actions', () => {
    const m = model();
    const category = entity('c', 'Category');
    m.entities.push(category);
    m.entities[0].fields.push({ id: 'category', name: 'categoryCode', type: 'string', required: false, unique: false });
    m.relationships.push({ id: 'r', sourceEntityId: 'p', sourceFieldId: 'category', targetEntityId: 'c', targetFieldId: 'code', onDelete: 'setNull' });
    const schema = file(m, 'prisma/schema.prisma');
    expect(schema).toContain('categoryCode String?');
    expect(schema).toContain('onDelete: SetNull');
    expect(schema).toContain('arcBack0 Product[]');
  });
  it('rejects collisions, unsafe names and invalid references', () => {
    const m = model();
    m.entities.push(entity('q', 'product'));
    expect(() => generateNodePrisma(m)).toThrow();
    const unsafe = model();
    unsafe.entities[0].name = '../escape';
    expect(() => generateNodePrisma(unsafe)).toThrow();
    const bad = model();
    bad.relationships.push({ id: 'r', sourceEntityId: 'missing', sourceFieldId: 'code', targetEntityId: 'p', targetFieldId: 'code', onDelete: 'restrict' });
    expect(() => generateNodePrisma(bad)).toThrow();
  });
  it('omits disabled endpoints and keeps authentication configurable', () => {
    const m = model();
    m.entities[0].operations = ['list'];
    m.entities[0].authEnabled = false;
    const app = file(m, 'src/app.module.ts');
    expect(app).toContain('@Get("")');
    expect(app).not.toContain('@Delete(');
    expect(app).toContain('"authEnabled": false');
  });
});

it('generates a constrained category and checks CRUD input', () => {
  const m = model();
  const field = m.entities[0].fields[0];
  Object.assign(field, { type: 'enum', values: ['BOOKS', 'ART'] });
  const schema = file(m, 'prisma/schema.prisma');
  expect(schema).toContain('  BOOKS\n  ART');
  expect(schema).toContain('code ArcEnum_');
  expect(file(m, 'src/app.module.ts')).toContain('f.values?.includes(value)');
  field.values = ['INVALID VALUE'];
  expect(() => generateNodePrisma(m)).toThrow('Invalid enum choices');
});

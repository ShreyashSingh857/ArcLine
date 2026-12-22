import { createHash } from 'node:crypto';
import { validChoices, type DataModelDefinition } from '../projects/data-model';

export interface GeneratedFile {
  path: string;
  content: string;
}

const words = (s: string) => s.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[_\s-]+/).filter(Boolean).map(w => w.toLowerCase());
const pascal = (s: string) => words(s).map(w => w[0].toUpperCase() + w.slice(1)).join('');
const camel = (s: string) => { const p = pascal(s); return p[0].toLowerCase() + p.slice(1); };
const snake = (s: string) => words(s).join('_');
const types = { string: 'String', integer: 'Int', decimal: 'Decimal', boolean: 'Boolean', datetime: 'DateTime', uuid: 'String', enum: 'Enum' } as const;
const q = (s: string) => JSON.stringify(s);

/** Pure generation only. No filesystem, database or process execution. */
export function generateNodePrisma(model: DataModelDefinition): GeneratedFile[] {
  if (model.schemaVersion !== 1) throw new Error('Unsupported data model version');
  if (!model.entities.length) throw new Error('At least one entity is required');
  const enums = new Map<string, string[]>();
  const seen = new Set<string>();
  const entities = model.entities.map(entity => {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(entity.name)) throw new Error('Unsafe entity name');
    const name = pascal(entity.name);
    const delegate = camel(entity.name);
    if (seen.has(name) || ['Prisma', 'String', 'Int', 'Boolean', 'Decimal', 'DateTime', 'Json', 'Bytes', 'BigInt'].includes(name)) throw new Error('Invalid or duplicate entity name');
    seen.add(name);
    const fieldNames = new Set<string>(['arcId']);
    const fields = entity.fields.map(field => {
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(field.name) || !(field.type in types)) throw new Error('Unsupported field');
      const key = camel(field.name);
      if (fieldNames.has(key) || /^arc(Relation|Back)/.test(key)) throw new Error('Duplicate or reserved field');
      fieldNames.add(key);
      let prismaType: string = types[field.type];
      if (field.type === 'enum') {
        if (!validChoices(field.values)) throw new Error('Invalid enum choices');
        const suffix = createHash('sha256').update(JSON.stringify([entity.id, field.id])).digest('hex').slice(0, 20);
        prismaType = 'ArcEnum_' + suffix;
        enums.set(prismaType, field.values);
      }
      return { ...field, prismaType, key, column: snake(field.name) };
    });
    return { ...entity, name, delegate, table: snake(entity.name), fields };
  });
  const relations = model.relationships.map((r, i) => {
    const source = entities.find(e => e.id === r.sourceEntityId);
    const target = entities.find(e => e.id === r.targetEntityId);
    const from = source?.fields.find(f => f.id === r.sourceFieldId);
    const to = target?.fields.find(f => f.id === r.targetFieldId);
    if (!source || !target || !from || !to || !to.unique || from.type === 'enum' || from.type !== to.type || (r.onDelete === 'setNull' && from.required)) throw new Error('Invalid relationship');
    return { ...r, source, target, from, to, index: i };
  });
  const schema = [
    'generator client {\n  provider = "prisma-client-js"\n}\n',
    'datasource db {\n  provider = "postgresql"\n}\n',
    ...Array.from(enums, ([name, values]) => 'enum ' + name + ' {\n  ' + values.join('\n  ') + '\n}\n'),
    ...entities.map(e => {
      const lines = ['  arcId String @id @default(uuid()) @db.Uuid @map("_arcline_id")'];
      for (const f of e.fields) {
        const attrs = [f.unique ? '@unique' : '', f.type === 'uuid' ? '@db.Uuid' : '', f.type === 'decimal' ? '@db.Decimal(18, 6)' : '', '@map(' + q(f.column) + ')'].filter(Boolean);
        lines.push('  ' + f.key + ' ' + f.prismaType + (f.required ? '' : '?') + ' ' + attrs.join(' '));
      }
      for (const r of relations.filter(r => r.source.id === e.id)) {
        const action = r.onDelete === 'setNull' ? 'SetNull' : r.onDelete === 'cascade' ? 'Cascade' : 'Restrict';
        lines.push('  arcRelation' + r.index + ' ' + r.target.name + (r.from.required ? '' : '?') + ' @relation("Arc' + r.index + '", fields: [' + r.from.key + '], references: [' + r.to.key + '], onDelete: ' + action + ')');
      }
      for (const r of relations.filter(r => r.target.id === e.id)) {
        lines.push('  arcBack' + r.index + ' ' + r.source.name + (r.from.unique ? '?' : '[]') + ' @relation("Arc' + r.index + '")');
      }
      lines.push('  @@map(' + q(e.table) + ')');
      return 'model ' + e.name + ' {\n' + lines.join('\n') + '\n}\n';
    }),
  ].join('\n');
  const metadata = entities.map(e => ({
    route: e.table, delegate: e.delegate, id: e.id, operations: e.operations, authEnabled: e.authEnabled, access: e.access,
    fields: e.fields.map(f => ({ key: f.key, type: f.type, values: f.values, required: f.required })),
  }));
  const controllers = metadata.map((e, i) => {
    const methods = [
      ['list', 'Get', '', ''], ['read', 'Get', ':id', 'id'],
      ['create', 'Post', '', 'body'], ['update', 'Patch', ':id', 'idbody'], ['delete', 'Delete', ':id', 'id'],
    ].filter(([op]) => e.operations.includes(op as never)).map(([op, verb, path, args]) => {
      const params = [args.includes('id') ? '@Param("id") id: string' : '', args.includes('body') ? '@Body() body: unknown' : '', '@Req() req: Request'].filter(Boolean).join(', ');
      return '  @' + verb + '(' + q(path) + ')\n  ' + op + '(' + params + ') { return this.crud.run(' + i + ', ' + q(op) + ', req' + (args.includes('id') ? ', id' : ', undefined') + (args.includes('body') ? ', body' : '') + '); }';
    });
    return '@Controller(' + q(e.route) + ')\nclass Entity' + i + 'Controller {\n  constructor(private readonly crud: CrudService) {}\n' + methods.join('\n') + '\n}';
  }).join('\n\n');
  const source = `import { Body, Controller, Delete, Get, Param, Patch, Post, Req, Injectable, Module, ForbiddenException, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { jwtVerify } from 'jose';

interface EntityMetadata {
  route: string; delegate: string; id: string; operations: string[]; authEnabled: boolean;
  access: Record<string, string>;
  fields: { key: string; type: string; values?: string[]; required: boolean }[];
}
const entities: EntityMetadata[] = ${JSON.stringify(metadata, null, 2)};

// Extend this policy for record-level authorization in the generated application.
@Injectable()
export class AuthorizationPolicy {
  async allows(_identity: unknown, _entityId: string, _operation: string, _id?: string): Promise<boolean> { return true; }
}

@Injectable()
class CrudService {
  private readonly db: PrismaClient;
  constructor(private readonly policy: AuthorizationPolicy) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
    this.db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  }
  async run(index: number, operation: string, req: Request, id?: string, body?: unknown) {
    const entity = entities[index];
    const access = entity.access[operation as keyof typeof entity.access];
    if (access !== 'public' && access !== 'authenticated') throw new ForbiddenException();
    let identity: unknown;
    // Public operations ignore credentials and do not establish an identity.
    if (access === 'authenticated') {
      if (!entity.authEnabled) throw new ForbiddenException();
      const { JWT_SECRET, JWT_ISSUER, JWT_AUDIENCE } = process.env;
      const token = req.headers.authorization?.match(/^Bearer (\\S+)$/)?.[1];
      if (!JWT_SECRET || !JWT_ISSUER || !JWT_AUDIENCE || !token) throw new UnauthorizedException();
      try {
        identity = (await jwtVerify(token, new TextEncoder().encode(JWT_SECRET), { issuer: JWT_ISSUER, audience: JWT_AUDIENCE, algorithms: ['HS256'], requiredClaims: ['sub', 'exp'] })).payload;
      } catch { throw new UnauthorizedException(); }
    }
    if (!(await this.policy.allows(identity, entity.id, operation, id))) throw new ForbiddenException();
    if (id !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new BadRequestException('Invalid id');
    const delegate = (this.db as unknown as Record<string, {
      findMany(): Promise<unknown>; findUnique(args: unknown): Promise<unknown>;
      create(args: unknown): Promise<unknown>; update(args: unknown): Promise<unknown>; delete(args: unknown): Promise<unknown>;
    }>)[entity.delegate];
    if (operation === 'list') return delegate.findMany();
    if (operation === 'read') {
      const result = await delegate.findUnique({ where: { arcId: id } });
      if (!result) throw new NotFoundException();
      return result;
    }
    if (operation === 'delete') return delegate.delete({ where: { arcId: id } });
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Expected object');
    const input = body as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    for (const key of Object.keys(input)) if (!entity.fields.some(f => f.key === key)) throw new BadRequestException('Unknown field');
    for (const f of entity.fields) {
      const value = input[f.key];
      if (value === undefined) {
        if (operation === 'create' && f.required) throw new BadRequestException('Missing ' + f.key);
        continue;
      }
      if (value === null && !f.required) { data[f.key] = null; continue; }
      const valid = f.type === 'string' ? typeof value === 'string'
        : f.type === 'enum' ? typeof value === 'string' && f.values?.includes(value)
        : f.type === 'integer' ? Number.isInteger(value) && Number(value) >= -2147483648 && Number(value) <= 2147483647
        : f.type === 'boolean' ? typeof value === 'boolean'
        : f.type === 'decimal' ? typeof value === 'number' && Number.isFinite(value)
        : f.type === 'datetime' ? typeof value === 'string' && !Number.isNaN(Date.parse(value))
        : f.type === 'uuid' ? typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) : false;
      if (!valid) throw new BadRequestException('Invalid ' + f.key);
      data[f.key] = f.type === 'datetime' ? new Date(value as string) : value;
    }
    return operation === 'create' ? delegate.create({ data }) : delegate.update({ where: { arcId: id }, data });
  }
}

${controllers}

@Module({ controllers: [${metadata.map((_, i) => 'Entity' + i + 'Controller').join(', ')}], providers: [CrudService, AuthorizationPolicy] })
export class AppModule {}
`;
  return [
    { path: 'prisma/schema.prisma', content: schema },
    { path: 'src/app.module.ts', content: source },
    { path: 'src/main.ts', content: "import 'reflect-metadata';\nimport { NestFactory } from '@nestjs/core';\nimport { AppModule } from './app.module';\nvoid NestFactory.create(AppModule).then(app => app.listen(Number(process.env.PORT || 3000)));\n" },
    { path: 'prisma.config.ts', content: "import { defineConfig, env } from 'prisma/config';\nexport default defineConfig({ schema: 'prisma/schema.prisma', datasource: { url: env('DATABASE_URL') } });\n" },
    { path: 'package.json', content: JSON.stringify({ private: true, scripts: { build: 'tsc', start: 'node dist/main.js', generate: 'prisma generate', migrate: 'prisma migrate deploy' }, dependencies: { '@nestjs/common': '11.2.14', '@nestjs/core': '11.2.14', '@nestjs/platform-express': '11.2.14', '@prisma/client': '7.10.1', '@prisma/adapter-pg': '7.10.1', pg: '8.23.1', jose: '6.1.0', 'reflect-metadata': '0.2.2', rxjs: '7.8.2' }, devDependencies: { prisma: '7.10.1', typescript: '5.9.3', '@types/node': '24.0.0', '@types/express': '5.0.0' }, overrides: { '@prisma/config': { effect: '3.22.1' }, prisma: { mysql2: '3.25.0' } } }, null, 2) + '\n' },
    { path: 'tsconfig.json', content: JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'commonjs', outDir: 'dist', strict: true, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true, skipLibCheck: true }, include: ['src/**/*.ts'] }, null, 2) + '\n' },
    { path: 'README.md', content: '# Generated application\n\nSet DATABASE_URL and, when authentication is enabled, JWT_SECRET, JWT_ISSUER and JWT_AUDIENCE. JWT verification accepts HS256 only. Access defaults to deny per operation. Explicit authenticated access permits any authenticated identity. Public operations allow anonymous requests and ignore any supplied credentials. Authenticated operations require authentication to be enabled and a valid JWT. Disabled authentication never grants authenticated access. Extend AuthorizationPolicy in src/app.module.ts for record-level authorization before exposing sensitive data.\n\nInstall dependencies, run npm run generate, review and create an initial migration with Prisma Migrate in an isolated development database, then build and start.\n' },
  ];
}

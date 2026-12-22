import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { validateDataModel } = require('../../backend/dist/projects/data-model.js');
const { generateNodePrisma } = require('../../backend/dist/generation/node-prisma.generator.js');
const fixtureRoot = new URL('../../.local-modules/regression/', import.meta.url);
const cases = JSON.parse(await readFile(new URL('suite.json', fixtureRoot), 'utf8')).cases;
const httpPath = '/api/items';
for (const test of cases) {
  const records = [];
  const pg = test.expected.storage === 'postgres';
  const instance = new Map();
  const routes = new Map();
  if (pg) {
    const generated = generateNodePrisma(validateDataModel(test.model)).find(file => file.path === 'prisma/schema.prisma');
    assert.ok(generated.content.includes('@@map("item")'));
    for (const field of test.model.entities[0].fields) {
      assert.ok(generated.content.includes('@map("' + field.name + '")'));
    }
  }
  for (const node of test.nodes) {
    const manifest = JSON.parse(await readFile(new URL('modules/' + node.module + '/arc-module.json', fixtureRoot), 'utf8'));
    const dependencies = {};
    for (const edge of test.edges.filter(edge => edge.target === node.id)) {
      const current = instance.get(edge.source);
      const provided = current.manifest.provides.find(port => port.id === edge.sourcePort);
      const needed = manifest.requires.find(port => port.id === edge.targetPort);
      assert.equal(provided.contractId, needed.contractId);
      assert.equal(provided.version, needed.version);
      assert.equal(provided.binding, needed.binding);
      assert.equal(provided.features.shape === needed.features.shape, !edge.adapter);
      const port = current.result.ports[edge.sourcePort];
      dependencies[edge.targetPort] = edge.adapter ? {
        async list() {
          const { rows, ...properties } = await port.list();
          return { ...properties, items: rows };
        },
      } : port;
    }
    const result = node.module === 'postgres' ? { ports: { database: {
      async connect() { return {
        async query(sql, args) {
          if (sql.startsWith('INSERT')) records.push({ name: args[1], category: args[2], detail: args[3] });
        },
        release() {},
      }; },
      async query() { return { rows: records }; },
    } } } : await (await import(new URL(join('modules', node.module, manifest.entrypoint).replaceAll('\\', '/'), fixtureRoot))).createModule({
      dependencies, http: { route(method, path, handler) { assert.equal(method, 'GET'); routes.set(path, handler); } },
    });
    instance.set(node.id, { result, manifest });
  }
  async function request(route, url = route) {
    let output;
    await routes.get(route)({ url }, { writeHead(status) { assert.equal(status, 200); }, end(value) { output = value; } });
    return output;
  }
  const result = JSON.parse(await request(httpPath));
  assert.equal(result.title, test.expected.title);
  assert.equal(result.storage, test.expected.storage);
  assert.deepEqual(result.items.map(item => item.name), test.expected.items);
  const filtered = JSON.parse(await request(httpPath, httpPath + '?category=' + encodeURIComponent(test.expected.category)));
  assert.deepEqual(filtered.items.map(item => item.name), [test.expected.item]);
  assert.ok((await request('/')).includes('<h1>' + test.title + '</h1>'));
  console.log('PASS', test.id);
}

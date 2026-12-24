import { posix } from 'node:path';
import type { GeneratedFile } from '../generation/node-prisma.generator';
import type { AbstractModule } from '../composition/types';

export interface ConcreteModuleInput {
  nodeId: string;
  manifest: Pick<AbstractModule, 'provides' | 'requires'> & { entrypoint: string };
  files: GeneratedFile[];
  config?: Record<string, unknown>;
}
export interface ConcreteConnection {
  source: string; target: string; sourcePort: string; targetPort: string;
  adapter?: GeneratedFile;
}
export interface AssemblyInput {
  modules: ConcreteModuleInput[];
  connections: ConcreteConnection[];
  nodeOrder: string[];
}

const safeId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(id) && id !== '.' && id !== '..';
function safePath(path: string) {
  return typeof path === 'string' && /^[A-Za-z0-9_./-]+$/.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..' && part !== 'node_modules' && part !== '.git');
}
function fail(message: string): never { throw new Error(message); }

/** Assemble source as data. Module code is executed only by the generated application. */
export function assembleModules(input: AssemblyInput): GeneratedFile[] {
  if (!input.modules.length || input.modules.length > 100 || input.connections.length > 1000) fail('Invalid assembly size');
  const modules = new Map(input.modules.map(m => [m.nodeId, m]));
  if (modules.size !== input.modules.length || input.nodeOrder.length !== modules.size ||
      new Set(input.nodeOrder).size !== modules.size || input.nodeOrder.some(id => !modules.has(id))) fail('Invalid node order');
  const files: GeneratedFile[] = [];
  const dependencies = new Map<string, string>();
  const add = (path: string, content: string) => {
    if (!safePath(path) || typeof content !== 'string' || Buffer.byteLength(content) > 2 * 1024 * 1024 ||
        files.some(f => f.path.toLowerCase() === path.toLowerCase())) fail('Invalid or duplicate output file');
    files.push({ path, content });
  };
  for (const module of input.modules) {
    if (!safeId(module.nodeId) || !safePath(module.manifest.entrypoint) ||
        !module.files.some(f => f.path === module.manifest.entrypoint)) fail('Invalid module entrypoint');
    for (const file of module.files) {
      if (!safePath(file.path)) fail('Invalid module path');
      if (file.path === 'package.json') {
        let pkg: { dependencies?: Record<string, string> };
        try { pkg = JSON.parse(file.content); } catch { return fail('Invalid module package'); }
        for (const [name, version] of Object.entries(pkg.dependencies ?? {})) {
          if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/.test(name) ||
              typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(version)) fail('Dependencies must use exact registry versions');
          if (dependencies.has(name) && dependencies.get(name) !== version) fail('Conflicting dependency versions: ' + name);
          dependencies.set(name, version);
        }
        continue;
      }
      add('modules/' + module.nodeId + '/' + file.path, file.content);
    }
  }
  const occupied = new Set<string>();
  const order = new Map(input.nodeOrder.map((id, index) => [id, index]));
  const edges = input.connections.map((edge, index) => {
    const source = modules.get(edge.source), target = modules.get(edge.target);
    if (!source || !target || !source.manifest.provides.some(p => p.id === edge.sourcePort) ||
        !target.manifest.requires.some(p => p.id === edge.targetPort) || order.get(edge.source)! >= order.get(edge.target)!) fail('Invalid assembly connection');
    const key = JSON.stringify([edge.target, edge.targetPort]);
    if (occupied.has(key)) fail('Duplicate required port');
    occupied.add(key);
    const adapter = edge.adapter ? 'adapters/' + index + '.mjs' : undefined;
    if (edge.adapter) add(adapter!, edge.adapter.content);
    return { source: edge.source, target: edge.target, sourcePort: edge.sourcePort, targetPort: edge.targetPort, adapter };
  });
  for (const module of input.modules) for (const port of module.manifest.requires) {
    if (!occupied.has(JSON.stringify([module.nodeId, port.id]))) fail('Unconnected required port');
  }
  const definitions = input.nodeOrder.map(id => {
    const module = modules.get(id)!;
    const pipelineInputs = module.manifest.requires.filter(port =>
      port.contractId === 'function.transform' && port.binding === 'function-pipeline-v1');
    const pipelineOutputs = module.manifest.provides.filter(port =>
      port.contractId === 'function.transform' && port.binding === 'function-pipeline-v1');
    if (pipelineInputs.length && pipelineOutputs.length && (pipelineInputs.length !== 1 || pipelineOutputs.length !== 1)) {
      fail('A function pipeline step must have one input and one output');
    }
    return { id, entry: './modules/' + id + '/' + module.manifest.entrypoint, config: module.config ?? {},
      provides: module.manifest.provides.map(p => p.id),
      ...(pipelineInputs.length && pipelineOutputs.length
        ? { pipeline: { input: pipelineInputs[0].id, output: pipelineOutputs[0].id } } : {}) };
  });
  add('assembly.json', JSON.stringify({ modules: definitions, connections: edges }, null, 2) + '\n');
  add('server.mjs', runtime);
  add('package.json', JSON.stringify({ name: 'arcline-application', private: true, type: 'module',
    scripts: { start: 'node server.mjs' }, dependencies: Object.fromEntries([...dependencies].sort(([a], [b]) => a.localeCompare(b))) }, null, 2) + '\n');
  add('Dockerfile', 'FROM node:24-bookworm-slim\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund\nCOPY . .\nUSER node\nENV PORT=4000\nEXPOSE 4000\nCMD ["node", "server.mjs"]\n');
  add('.dockerignore', 'node_modules\n.git\n.env*\n');
  const postgresModules = input.modules.filter(m => m.manifest.provides.some(p => p.contractId === 'sql.postgres' && p.binding === 'postgres-pool'));
  const postgres = postgresModules.length > 0;
  const databaseNames = new Set<string>();
  for (const module of postgresModules) {
    const config = module.config?.postgres as { databaseName?: unknown } | undefined;
    const name = config?.databaseName;
    if (name === undefined) continue;
    if (typeof name !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name)) fail('Invalid PostgreSQL database name');
    databaseNames.add(name);
  }
  if (databaseNames.size > 1) fail('Generated Compose supports one PostgreSQL database name');
  const [databaseName = 'app'] = databaseNames;
  const database = postgres
    ? '      DATABASE_URL: postgresql://app:${APP_DB_PASSWORD:?Set APP_DB_PASSWORD}@postgres:5432/' + databaseName + '\n'
    : '      DATABASE_URL: ${DATABASE_URL:-}\n';
  const services = postgres
    ? '    depends_on:\n      postgres:\n        condition: service_healthy\n  postgres:\n    image: postgres:17-alpine\n    environment:\n      POSTGRES_USER: app\n      POSTGRES_DB: "' + databaseName + '"\n      POSTGRES_PASSWORD: ${APP_DB_PASSWORD:?Set APP_DB_PASSWORD}\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U app -d ' + databaseName + '"]\n      interval: 3s\n      timeout: 3s\n      retries: 20\n    volumes:\n      - appdata:/var/lib/postgresql/data\nvolumes:\n  appdata:\n'
    : '';
  add('compose.yaml', 'services:\n  app:\n    build: .\n    environment:\n' + database + '      APP_JWT_SECRET: ${APP_JWT_SECRET:-}\n      PORT: 4000\n    ports:\n      - "127.0.0.1:${APP_HOST_PORT:-19400}:4000"\n' + services);
  return files;
}

const runtime = `import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, relative, extname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
const plan = JSON.parse(await readFile(new URL('./assembly.json', import.meta.url), 'utf8'));
const routes = [], statics = [], instances = new Map();
const http = {
  route(method, path, handler) { routes.push({method: method.toUpperCase(), path, handler}); },
  static(prefix, directory) { statics.push({prefix, directory: directory instanceof URL ? fileURLToPath(directory) : directory}); }
};
const base = new URL('./', import.meta.url);
for (const node of plan.modules) {
  const dependencies = Object.create(null);
  for (const edge of plan.connections.filter(e => e.target === node.id)) {
    let value = instances.get(edge.source)?.ports?.[edge.sourcePort];
    if (value === undefined) throw Error('Missing provider port ' + edge.sourcePort);
    if (edge.adapter) {
      const adapter = await import(new URL(edge.adapter, base));
      if (typeof adapter.adapt !== 'function') throw Error('Invalid adapter');
      value = await adapter.adapt(value, {config: node.config});
    }
    dependencies[edge.targetPort] = value;
  }
  const module = await import(new URL(node.entry, base));
  const instance = await module.createModule({config: node.config, dependencies, http});
  if (!instance?.ports || node.provides.some(p => instance.ports[p] === undefined)) throw Error('Invalid module ports: ' + node.id);
  if (node.pipeline) {
    const previous = dependencies[node.pipeline.input], transform = instance.ports[node.pipeline.output];
    if (typeof previous !== 'function' || typeof transform !== 'function') throw Error('Invalid function pipeline: ' + node.id);
    instances.set(node.id, { ...instance, ports: { ...instance.ports,
      [node.pipeline.output]: async input => transform(await previous(input)) } });
  } else {
    instances.set(node.id, instance);
  }
}
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon'};
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    for (const route of routes) {
      const a = route.path.split('/'), b = path.split('/');
      if (route.method !== req.method || a.length !== b.length) continue;
      const params = Object.create(null);
      if (!a.every((part,i) => part.startsWith(':') ? (params[part.slice(1)] = decodeURIComponent(b[i]), true) : part === b[i])) continue;
      await route.handler(req,res,params); return;
    }
    if (req.method === 'GET') for (const entry of statics) {
      if (!path.startsWith(entry.prefix)) continue;
      const root = resolve(entry.directory), suffix = decodeURIComponent(path.slice(entry.prefix.length)) || 'index.html';
      const file = resolve(root, suffix), rel = relative(root,file);
      if (!rel || rel.startsWith('..') || isAbsolute(rel) || !mime[extname(file)]) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, {'Content-Type': mime[extname(file)], 'X-Content-Type-Options':'nosniff'});
        res.end(await readFile(file)); return;
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    res.writeHead(404); res.end('Not found');
  } catch { if (!res.headersSent) res.writeHead(500); res.end('Internal server error'); }
});
server.listen(Number(process.env.PORT || 4000), '0.0.0.0');
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => server.close(async () => {
  for (const instance of [...instances.values()].reverse()) await instance.close?.();
  process.exit(0);
}));
`;

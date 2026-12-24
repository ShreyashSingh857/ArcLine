import { assembleModules, AssemblyInput } from './module-assembly';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const port = (id: string) => ({ id, contractId: 'example', version: '1.0.0', binding: 'local', features: {} });
function fixture(): AssemblyInput {
  return { nodeOrder: ['provider', 'consumer'], modules: [
    { nodeId: 'provider', manifest: { entrypoint: 'src/index.mjs', provides: [port('out')], requires: [] },
      files: [{ path: 'src/index.mjs', content: 'export async function createModule(){return {ports:{out:42}}}' }] },
    { nodeId: 'consumer', manifest: { entrypoint: 'src/index.mjs', provides: [], requires: [port('in')] },
      files: [{ path: 'src/index.mjs', content: 'export async function createModule(){return {ports:{}}}' }] },
  ], connections: [{ source: 'provider', sourcePort: 'out', target: 'consumer', targetPort: 'in' }] };
}
describe('concrete module assembly', () => {
  it('runs a composed function pipeline and adapter in the generated application', async () => {
    const input = fixture();
    const pipelinePort = (id: string) => ({ id, contractId: 'function.transform', version: '1.0.0',
      binding: 'function-pipeline-v1', features: { schema: 'number' } });
    input.modules[0].manifest.provides = [pipelinePort('out')];
    input.modules[0].files[0].content = 'export async function createModule(){return {ports:{out:x=>x+1}}}';
    input.modules[1].manifest.requires = [pipelinePort('in')];
    input.modules[1].manifest.provides = [pipelinePort('next')];
    input.modules[1].files[0].content = 'export async function createModule(){return {ports:{next:x=>x*2}}}';
    input.modules.push({ nodeId: 'route', manifest: { entrypoint: 'src/index.mjs', provides: [], requires: [pipelinePort('run')] },
      files: [{ path: 'src/index.mjs', content: 'export async function createModule({dependencies,http}){http.route("GET","/value",async (_req,res)=>res.end(String(await dependencies.run(20))));return {ports:{}}}' }] });
    input.nodeOrder.push('route');
    input.connections.push({ source: 'consumer', sourcePort: 'next', target: 'route', targetPort: 'run',
      adapter: { path: 'adapter.mjs', content: 'export const adapt = fn => async value => (await fn(value))*2;' } });
    const dir = await mkdtemp(join(tmpdir(), 'arcline-assembly-test-'));
    const socket = createServer();
    await new Promise<void>(resolve => socket.listen(0, '127.0.0.1', resolve));
    const address = socket.address();
    if (!address || typeof address === 'string') throw new Error('No test port');
    const port = address.port;
    await new Promise<void>(resolve => socket.close(() => resolve()));
    let child: ReturnType<typeof spawn> | undefined;
    try {
      for (const file of assembleModules(input)) {
        const path = join(dir, file.path);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, file.content);
      }
      child = spawn(process.execPath, ['server.mjs'], { cwd: dir, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
      let response: Response | undefined;
      for (let i = 0; i < 80; i++) {
        try { response = await fetch(`http://127.0.0.1:${port}/value`); break; } catch { await new Promise(r => setTimeout(r, 100)); }
      }
      expect(response?.status).toBe(200);
      expect(await response?.text()).toBe('84');
    } finally {
      if (child && child.exitCode === null) {
        const closed = new Promise<void>(resolve => child!.once('close', () => resolve()));
        child.kill(); await closed;
      }
      await rm(dir, { recursive: true, force: true });
    }
  }, 15000);
  it('marks callable transformation steps for automatic pipeline composition', () => {
    const input = fixture();
    const pipelinePort = (id: string) => ({ id, contractId: 'function.transform', version: '1.0.0',
      binding: 'function-pipeline-v1', features: { schema: 'text' } });
    input.modules[0].manifest.provides = [pipelinePort('out')];
    input.modules[1].manifest.requires = [pipelinePort('in')];
    input.modules[1].manifest.provides = [pipelinePort('next')];
    const files = assembleModules(input);
    const plan = JSON.parse(files.find(file => file.path === 'assembly.json')!.content);
    expect(plan.modules[1].pipeline).toEqual({ input: 'in', output: 'next' });
    expect(files.find(file => file.path === 'server.mjs')!.content).toContain('transform(await previous(input))');
  });
  it('emits independent module files and a dependency ordered bootstrap', () => {
    const files = assembleModules(fixture());
    expect(files.map(f => f.path)).toContain('modules/provider/src/index.mjs');
    const plan = JSON.parse(files.find(f => f.path === 'assembly.json')!.content);
    expect(plan.modules.map((m: { id: string }) => m.id)).toEqual(['provider', 'consumer']);
    expect(plan.connections[0].targetPort).toBe('in');
    expect(files.find(f => f.path === 'server.mjs')!.content).toContain('module.createModule');
  });
  it('includes adapter code and rejects missing connections', () => {
    const input = fixture();
    input.connections[0].adapter = { path: 'adapter.mjs', content: 'export const adapt = x => x;' };
    expect(assembleModules(input).some(f => f.path === 'adapters/0.mjs')).toBe(true);
    input.connections = [];
    expect(() => assembleModules(input)).toThrow('Unconnected required port');
  });
  it('uses the selected PostgreSQL database name throughout generated Compose', () => {
    const input = fixture();
    Object.assign(input.modules[0].manifest.provides[0], { contractId: 'sql.postgres', binding: 'postgres-pool' });
    input.modules[0].config = { postgres: { databaseName: 'inventory' } };
    const compose = assembleModules(input).find(file => file.path === 'compose.yaml')?.content;
    expect(compose).toContain('@postgres:5432/inventory');
    expect(compose).toContain('POSTGRES_DB: "inventory"');
    expect(compose).toContain('pg_isready -U app -d inventory');
    input.modules[0].config = { postgres: { databaseName: 'invalid/name' } };
    expect(() => assembleModules(input)).toThrow('Invalid PostgreSQL database name');
  });

  it('passes the application JWT secret through the generated Compose environment', () => {
    const compose = assembleModules(fixture()).find(file => file.path === 'compose.yaml')?.content;
    expect(compose).toContain('APP_JWT_SECRET: ${APP_JWT_SECRET:-}');
  });
  it('rejects path traversal, cycles and conflicting dependencies', () => {
    const unsafe = fixture(); unsafe.modules[0].files.push({ path: '../escape', content: '' });
    expect(() => assembleModules(unsafe)).toThrow('Invalid module path');
    const cycle = fixture(); cycle.nodeOrder.reverse();
    expect(() => assembleModules(cycle)).toThrow('Invalid assembly connection');
    const conflict = fixture();
    conflict.modules[0].files.push({ path: 'package.json', content: '{"dependencies":{"pg":"8.1.0"}}' });
    conflict.modules[1].files.push({ path: 'package.json', content: '{"dependencies":{"pg":"8.2.0"}}' });
    expect(() => assembleModules(conflict)).toThrow('Conflicting dependency versions');
  });
});

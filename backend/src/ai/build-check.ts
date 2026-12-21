import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { GeneratedFile } from './adapter-agent';

const execute = promisify(execFile);
const docker = (args: string[], timeout: number) => execute('docker', args, {
  timeout, windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8',
});
const dockerfile = `FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN if [ ! -f package-lock.json ]; then npm install --package-lock-only --ignore-scripts --no-audit --no-fund; fi && npm ci --ignore-scripts --no-audit --no-fund
COPY . .
USER node
`;
// This script runs inside the isolated container. Module initialization may execute there.
const check = `
const fs=require('node:fs'), cp=require('node:child_process'), path=require('node:path');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
(async()=>{
 const files=['src','modules','adapters'].flatMap(dir=>fs.existsSync(dir)?walk(dir):[]);
 for(const f of files.filter(f=>/\\.(mjs|cjs|js|ts)$/.test(f))){
  const ts=f.endsWith('.ts');
  const source=ts?require('node:module').stripTypeScriptTypes(fs.readFileSync(f,'utf8')):undefined;
  const r=cp.spawnSync(process.execPath,ts?['--input-type=module','--check']:['--check',f],{input:source,encoding:'utf8',timeout:10000});
  if(r.status!==0)throw Error(r.stderr||'Syntax check failed: '+f);
 }
 if(fs.existsSync('tsconfig.json') && fs.existsSync('node_modules/typescript/bin/tsc')){
  const r=cp.spawnSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{encoding:'utf8',timeout:30000});
  if(r.status!==0)throw Error(r.stdout+'\\n'+r.stderr);
 }
 for(const f of files.filter(f=>/adapters[/\\\\][^/\\\\]+\\.(mjs|js|ts)$/.test(f))){
  const mod=await import(require('node:url').pathToFileURL(path.resolve(f)).href);
  if(typeof mod.adapt!=='function')throw Error('Adapter must export adapt: '+f);
 }
 if(fs.existsSync('.arcline-check.mjs')){
  const r=cp.spawnSync(process.execPath,['.arcline-check.mjs'],{encoding:'utf8',timeout:15000});
  if(r.status!==0)throw Error(r.stderr||r.stdout||'Behavioral test failed');
 }
 console.log('Isolated syntax and adapter import checks passed');
})().catch(e=>{console.error(e.message);process.exitCode=1});`;

export function checkBuildFiles(files: GeneratedFile[]): void {
  if (!Array.isArray(files) || !files.length || files.length > 1000) throw new Error('Invalid build files');
  const seen = new Set<string>();
  let size = 0;
  for (const file of files) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string' ||
        !/^[a-zA-Z0-9_./-]+$/.test(file.path) || file.path.split('/').some(p => !p || p === '.' || p === '..') ||
        /(^|\/)(node_modules|\.git|\.npmrc|\.env[^/]*|Dockerfile[^/]*|\.dockerignore)(\/|$)/i.test(file.path) || seen.has(file.path))
      throw new Error('Invalid build file path');
    seen.add(file.path); size += Buffer.byteLength(file.content);
    if (size > 8 * 1024 * 1024) throw new Error('Build files exceed limit');
  }
  if (!seen.has('package.json')) throw new Error('Package manifest required');
  // Prevent installation from arbitrary URLs, local paths or Git repositories.
  const manifest = JSON.parse(files.find(f => f.path === 'package.json')!.content);
  for (const group of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const [name, version] of Object.entries(manifest[group] ?? {})) {
      if (!/^(@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(name) || typeof version !== 'string' ||
          !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw new Error('Dependencies must use pinned registry versions');
    }
  }
  if (manifest.workspaces || manifest.scripts?.preinstall || manifest.scripts?.install || manifest.scripts?.postinstall || manifest.scripts?.prepare)
    throw new Error('Install lifecycle scripts and workspaces are unsupported');
  const lockFile = files.find(f => f.path === 'package-lock.json');
  if (!lockFile) return;
  const lock = JSON.parse(lockFile.content);
  if (lock.lockfileVersion !== 3 || !lock.packages) throw new Error('A v3 lockfile is required');
  for (const [name, pkg] of Object.entries(lock.packages) as [string, { resolved?: string; integrity?: string; link?: boolean }][]) {
    if (name && (pkg.link || !pkg.integrity || !pkg.resolved || !/^https:\/\/registry\.npmjs\.org\//.test(pkg.resolved)))
      throw new Error('Lockfile packages must be integrity-pinned npm registry entries');
  }
}

// Install scripts are disabled. Generated code only runs in a network-isolated container.
export async function checkBuild(files: GeneratedFile[], testSource?: string): Promise<{ ok: boolean; output: string; lockfile?: string }> {
  let directory: string | undefined;
  const name = 'arcline-ai-check-' + randomUUID();
  try {
    // Deployment files are generated separately and never used as the checker Dockerfile.
    const inputs = files.filter(f => f.path !== 'Dockerfile' && f.path !== '.dockerignore');
    checkBuildFiles(inputs);
    if (inputs.some(f => f.path === '.arcline-check.mjs') || (testSource && Buffer.byteLength(testSource) > 65536)) throw new Error('Invalid behavioral test');
    directory = await mkdtemp(join(tmpdir(), 'arcline-ai-check-'));
    for (const file of inputs) {
      const dest = join(directory, ...file.path.split('/'));
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, file.content);
    }
    await writeFile(join(directory, 'Dockerfile'), dockerfile);
    if (testSource) await writeFile(join(directory, '.arcline-check.mjs'), testSource);
    await writeFile(join(directory, '.dockerignore'), 'node_modules\n.git\n.env*\n');
    await docker(['build', '--tag', name, '--file', join(directory, 'Dockerfile'), directory], 180000);
    const result = await docker(['run', '--rm', '--name', name, '--network=none', '--read-only',
      '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m', '--cap-drop=ALL', '--security-opt=no-new-privileges:true',
      '--memory=768m', '--cpus=1', '--pids-limit=128', '--user=1000:1000', name, 'node', '-e', check], 60000);
    const lockfile = (await docker(['run', '--rm', '--network=none', '--read-only', name, 'cat', '/app/package-lock.json'], 30000)).stdout;
    checkBuildFiles([...inputs.filter(f => f.path !== 'package-lock.json'), { path: 'package-lock.json', content: lockfile }]);
    return { ok: true, output: result.stdout.slice(-12000), lockfile };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; message?: string };
    const output = ([e.stdout, e.stderr].filter(Boolean).join('\n') || e.message || 'Isolated check failed').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
      .replace(/(?:sk-|sk_)[a-zA-Z0-9_-]+/g, '[redacted]').slice(-12000);
    return { ok: false, output };
  } finally {
    await docker(['rm', '-f', name], 10000).catch(() => undefined);
    await docker(['image', 'rm', '-f', name], 15000).catch(() => undefined);
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

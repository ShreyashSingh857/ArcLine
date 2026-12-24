import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { TextDecoder } from 'node:util';
import type { AbstractModule } from '../composition/types';
import type { ConcreteModuleInput } from '../build-worker/module-assembly';
import { readZipFiles } from './zip-files';

export type ModuleKind = 'function' | 'micro-module' | 'module' | 'composite';
export type CompositeDefinition = {
  nodes: { id: string; moduleVersionId: string; config?: Record<string, unknown> }[];
  edges: { source: string; sourcePort: string; target: string; targetPort: string }[];
  inputs: { portId: string; nodeId: string; targetPort: string }[];
  outputs: { portId: string; nodeId: string; sourcePort: string }[];
};
export type HubManifest = AbstractModule & { schemaVersion: 1; entrypoint?: string; kind?: ModuleKind; composition?: CompositeDefinition };
export type HubSelection = { moduleId: string; versionId: string };
type HubDetail = { id: string; versionId: string; version: string; digest: string | null; manifest: HubManifest | null };

// Resolve with the requesting user's token before queuing. The worker never stores it.
@Injectable()
export class HubClient {
  private readonly base = (process.env.MODULEHUB_INTERNAL_URL || 'http://127.0.0.1:14302').replace(/\/$/, '');
  private async get(route: string, authorization: string, limit: number): Promise<Buffer> {
    let response: Response;
    try { response = await fetch(this.base + '/api' + route, { headers: { Authorization: authorization },
      redirect: 'error', signal: AbortSignal.timeout(15000) }); }
    catch { throw new ServiceUnavailableException('ModuleHub unavailable'); }
    if (response.status === 404 || response.status === 403) throw new NotFoundException('Module not found');
    if (!response.ok || !response.body) throw new ServiceUnavailableException('ModuleHub request failed');
    const reader = response.body.getReader(), chunks: Buffer[] = []; let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) { await reader.cancel(); throw new BadRequestException('Module exceeds size limit'); }
        chunks.push(Buffer.from(value));
      }
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      throw new ServiceUnavailableException('ModuleHub response interrupted');
    }
    return Buffer.concat(chunks);
  }

  async visibleManifests(authorization: string): Promise<Map<string, HubManifest>> {
    if (!/^Bearer [^ ]+$/.test(authorization)) throw new BadRequestException('Invalid ModuleHub authorization');
    const response = await this.get('/modules', authorization, 4 * 1024 * 1024);
    let payload: HubDetail[];
    try { payload = JSON.parse(response.toString('utf8')); }
    catch { throw new ServiceUnavailableException('Invalid ModuleHub catalog'); }
    if (!Array.isArray(payload)) throw new ServiceUnavailableException('Invalid ModuleHub catalog');
    const manifests = new Map<string, HubManifest>();
    for (const item of payload) {
      const manifest = item?.manifest;
      if (typeof item?.versionId === 'string' && manifest?.schemaVersion === 1 && manifest.runtime === 'node' &&
          item.version === manifest.version && Array.isArray(manifest.provides) && Array.isArray(manifest.requires) &&
          typeof item.digest === 'string' && /^[a-f0-9]{64}$/.test(item.digest)) manifests.set(item.versionId, manifest);
    }
    return manifests;
  }

  async resolve(selection: HubSelection, expected: AbstractModule, nodeId: string, authorization: string): Promise<ConcreteModuleInput> {
    const resolved = await this.resolvePackage(selection, authorization);
    const m = resolved.manifest;
    const metadata: AbstractModule = { id: m.id, name: m.name, version: m.version, runtime: m.runtime, type: m.type,
      ...(m.dataAccess ? { dataAccess: m.dataAccess } : {}), provides: m.provides, requires: m.requires };
    if (!isDeepStrictEqual(metadata, expected) || !m.entrypoint)
      throw new BadRequestException('Hub module does not match the saved blueprint definition');
    return { nodeId, manifest: { ...m, entrypoint: m.entrypoint }, files: resolved.files };
  }

  async resolveVersion(versionId: string, authorization: string, catalog: Map<string, string>) {
    const moduleId = catalog.get(versionId);
    if (!moduleId) throw new NotFoundException('A selected ModuleHub version is unavailable');
    return this.resolvePackage({ moduleId, versionId }, authorization);
  }

  async visibleVersions(authorization: string): Promise<Map<string, string>> {
    if (!/^Bearer [^ ]+$/.test(authorization)) throw new BadRequestException('Invalid ModuleHub authorization');
    const response = await this.get('/modules', authorization, 4 * 1024 * 1024);
    let payload: HubDetail[];
    try { payload = JSON.parse(response.toString('utf8')); }
    catch { throw new ServiceUnavailableException('Invalid ModuleHub catalog'); }
    if (!Array.isArray(payload)) throw new ServiceUnavailableException('Invalid ModuleHub catalog');
    return new Map(payload.filter(item => item?.manifest?.schemaVersion === 1 && typeof item.id === 'string' &&
      typeof item.versionId === 'string' && typeof item.digest === 'string').map(item => [item.versionId, item.id]));
  }

  private async resolvePackage(selection: HubSelection, authorization: string): Promise<{ manifest: HubManifest; files: { path: string; content: string }[] }> {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(selection.moduleId) || !/^[a-zA-Z0-9_-]{1,100}$/.test(selection.versionId) ||
        !/^Bearer [^ ]+$/.test(authorization)) throw new BadRequestException('Invalid Hub selection');
    let detail: HubDetail;
    try { detail = JSON.parse((await this.get('/modules/' + selection.moduleId, authorization, 128 * 1024)).toString('utf8')); }
    catch (e) { if (e instanceof SyntaxError) throw new BadRequestException('Invalid Hub response'); throw e; }
    const m = detail.manifest;
    if (!m || m.schemaVersion !== 1 || m.runtime !== 'node' || detail.versionId !== selection.versionId ||
        detail.version !== m.version || !detail.digest || !/^[a-f0-9]{64}$/.test(detail.digest))
      throw new BadRequestException('Select a validated concrete module version');
    const zip = await this.get('/modules/' + selection.moduleId + '/source', authorization, 8 * 1024 * 1024);
    if (createHash('sha256').update(zip).digest('hex') !== detail.digest) throw new BadRequestException('Module source digest mismatch');
    const contents = readZipFiles(zip), manifestBytes = contents.get('arc-module.json');
    let archiveManifest: unknown;
    try { archiveManifest = JSON.parse(manifestBytes?.toString('utf8') ?? ''); } catch { throw new BadRequestException('Invalid source manifest'); }
    // The Hub normalizes the manifest before storing it. Match the fields that affect execution.
    const raw = archiveManifest as HubManifest;
    if (!raw || !['schemaVersion','id','name','version','runtime','type','dataAccess','entrypoint','provides','requires','kind','composition']
      .every(k => isDeepStrictEqual(raw[k as keyof HubManifest], m[k as keyof HubManifest])))
      throw new BadRequestException('Source manifest differs from Hub metadata');
    const files: { path: string; content: string }[] = [];
    let total = 0;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    for (const [path, bytes] of contents) {
      total += bytes.length;
      if (total > 4 * 1024 * 1024 || contents.size > 500 || !/\.(mjs|js|json|html|css|svg|md|txt)$/i.test(path) ||
          path.split('/').some(p => p.startsWith('.') || p === 'node_modules')) throw new BadRequestException('Unsupported module file');
      try { files.push({ path, content: decoder.decode(bytes) }); } catch { throw new BadRequestException('Module files must be UTF-8 text'); }
    }
    if (m.kind !== 'composite' && (!m.entrypoint || !files.some(f => f.path === m.entrypoint))) throw new BadRequestException('Module entrypoint missing');
    return { manifest: m, files };
  }
}

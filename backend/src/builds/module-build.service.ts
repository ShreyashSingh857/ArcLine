import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { HubClient, HubSelection } from '../registry/hub-client';
import { planModules } from '../registry/module-plan';
import { parseComposition } from '../composition/format';
import { emptyDataModel, readDataModel } from '../projects/data-model';
import { applyPostgresSettings, canvasBuildSettings } from './canvas-build-settings';
import { sealAiConfig } from '../ai/credentials';
import type { AiConfig } from '../ai/adapter-agent';

@Injectable()
export class ModuleBuildService {
  constructor(private readonly db: PrismaService, private readonly hub: HubClient) {}

  async create(ownerId: string, projectId: string, input: unknown, authorization: string) {
    const project = await this.db.project.findFirst({ where: { id: projectId, ownerId },
      select: { blueprint: true, composition: true, compositionRevision: true, dataModel: true, dataModelRevision: true } });
    if (!project) throw new NotFoundException('Project not found');
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid build request');
    const body = input as Record<string, unknown>;
    if (Object.keys(body).some(k => !['blueprintId','selections','adapterEdges','ai'].includes(k)) ||
        typeof body.blueprintId !== 'string' || !body.selections || typeof body.selections !== 'object' || Array.isArray(body.selections) ||
        !Array.isArray(body.adapterEdges) || !body.adapterEdges.every(e => typeof e === 'string'))
      throw new BadRequestException('Invalid build request');
    const doc = parseComposition({ ...(project.composition as object), revision: project.compositionRevision });
    const graph = doc.blueprints.find(b => b.id === body.blueprintId);
    const selections = body.selections as Record<string, HubSelection>;
    if (!graph || !graph.nodes.length || graph.nodes.length > 32 || Object.keys(selections).length !== graph.nodes.length || body.adapterEdges.length > 16)
      throw new BadRequestException('Invalid blueprint or module selections');
    for (const node of graph.nodes) {
      const s = selections[node.id];
      if (!s || typeof s.moduleId !== 'string' || typeof s.versionId !== 'string' || !doc.modules.some(m => m.id === node.moduleId))
        throw new BadRequestException('Select a Hub version for every node');
    }
    const settings = canvasBuildSettings(graph, project.blueprint, selections, project.dataModelRevision);
    // Resolve sequentially to bound memory and the number of concurrent Hub requests.
    const modules = [];
    for (const node of graph.nodes) {
      const module = await this.hub.resolve(selections[node.id], doc.modules.find(m => m.id === node.moduleId)!, node.id, authorization);
      modules.push(applyPostgresSettings(module, settings.postgres.get(node.id)));
    }
    if (modules.reduce((n, m) => n + m.files.reduce((s, f) => s + Buffer.byteLength(f.content), 0), 0) > 6 * 1024 * 1024)
      throw new BadRequestException('Selected modules exceed build size limit');
    let plan;
    try { plan = planModules(doc, graph.id, modules, body.adapterEdges as string[]); }
    catch (e) { throw new BadRequestException((e as Error).message); }
    let sealed: string | undefined;
    if (plan.adapters.length) {
      try { sealed = sealAiConfig(body.ai as AiConfig, ownerId, projectId); }
      catch { throw new BadRequestException('Valid allowed AI endpoint, model, key and server encryption configuration are required'); }
    }
    const model = settings.useProjectSchema ? readDataModel(project.dataModel) : emptyDataModel();
    const snapshot = { kind: 'module-assembly-v1', ownerId, projectId, plan, model, ...(sealed ? { sealed } : {}) };
    const build = await this.db.build.create({ data: { projectId, revision: project.compositionRevision, snapshot: snapshot as never } });
    return { id: build.id, revision: build.revision, status: build.status };
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { readBlueprint } from '../projects/blueprint';
import { HubClient } from '../registry/hub-client';
import { expandBlueprint } from '../registry/expand-blueprint';
import { planModules } from '../registry/module-plan';
import { applyPostgresSettings, canvasBuildSettings } from './canvas-build-settings';
import { emptyDataModel, readDataModel } from '../projects/data-model';
import { sealAiConfig } from '../ai/credentials';
import type { AiConfig } from '../ai/adapter-agent';
import type { ContractDefinition } from '../composition/types';

@Injectable()
export class BlueprintBuildService {
  constructor(private readonly db: PrismaService, private readonly hub: HubClient) {}

  async create(ownerId: string, projectId: string, input: unknown, authorization: string) {
    const project = await this.db.project.findFirst({ where: { id: projectId, ownerId },
      select: { blueprint: true, revision: true, dataModel: true, dataModelRevision: true } });
    if (!project) throw new NotFoundException('Project not found');
    if (input !== undefined && (!input || typeof input !== 'object' || Array.isArray(input)))
      throw new BadRequestException('Invalid Blueprint build request');
    const body = (input ?? {}) as Record<string, unknown>;
    const adapterEdges = body.adapterEdges ?? [];
    if (Object.keys(body).some(key => !['adapterEdges', 'ai'].includes(key)) ||
        !Array.isArray(adapterEdges) || adapterEdges.length > 16 || !adapterEdges.every(id => typeof id === 'string'))
      throw new BadRequestException('Invalid Blueprint build request');
    const canvas = readBlueprint(project.blueprint);
    if (!canvas.nodes.length || canvas.nodes.length > 32 || canvas.edges.length > 64)
      throw new BadRequestException('Add up to 32 nodes and 64 connections before building');
    const catalog = await this.hub.visibleVersions(authorization);
    try {
      const expanded = await expandBlueprint(canvas.nodes, canvas.edges,
        version => this.hub.resolveVersion(version, authorization, catalog));
      const selections = Object.fromEntries(canvas.nodes.map(node => [node.id,
        { moduleId: node.moduleVersionId, versionId: node.moduleVersionId }]));
      const settingsGraph = { id: 'arcline.saved-canvas', name: canvas.name ?? 'Blueprint',
        nodes: canvas.nodes.map(node => ({ id: node.id, moduleId: node.moduleVersionId, position: node.position })),
        edges: canvas.edges.map(edge => ({ ...edge, sourcePort: edge.sourcePort!, targetPort: edge.targetPort! })) };
      const settings = canvasBuildSettings(settingsGraph, project.blueprint, selections, project.dataModelRevision,
        new Map(expanded.modules.map(module => [module.nodeId, module.manifest])));
      expanded.modules = expanded.modules.map(module => applyPostgresSettings(module, settings.postgres.get(module.nodeId)));
      const size = expanded.modules.reduce((total, module) =>
        total + module.files.reduce((sum, file) => sum + Buffer.byteLength(file.content), 0), 0);
      if (size > 6 * 1024 * 1024) throw new Error('Selected modules exceed build size limit');
      const plan = planModules(expanded.document, 'arcline.saved-canvas', expanded.modules, adapterEdges);
      // Adapter prompts use the published contract identity, including when the
      // validator had to scope an internal contract ID by version.
      for (const task of plan.adapters) {
        const connection = plan.assembly.connections[task.edgeIndex];
        const source = expanded.modules.find(module => module.nodeId === connection.source)!;
        const target = expanded.modules.find(module => module.nodeId === connection.target)!;
        const offer = source.manifest.provides.find(port => port.id === connection.sourcePort)!;
        const need = target.manifest.requires.find(port => port.id === connection.targetPort)!;
        task.request.sourcePort = structuredClone(offer);
        task.request.targetPort = structuredClone(need);
        task.request.sourceContract = { ...task.request.sourceContract as ContractDefinition, id: offer.contractId, name: offer.contractId };
        task.request.targetContract = { ...task.request.targetContract as ContractDefinition, id: need.contractId, name: need.contractId };
      }
      let sealed: string | undefined;
      if (plan.adapters.length) {
        try { sealed = sealAiConfig(body.ai as AiConfig, ownerId, projectId); }
        catch { throw new Error('Valid allowed AI endpoint, model, key and server encryption configuration are required'); }
      }
      const model = settings.useProjectSchema ? readDataModel(project.dataModel) : emptyDataModel();
      const snapshot = { kind: 'module-assembly-v1', ownerId, projectId, plan, model, ...(sealed ? { sealed } : {}) };
      const build = await this.db.build.create({ data: { projectId, revision: project.revision, snapshot: snapshot as never } });
      return { id: build.id, revision: build.revision, status: build.status };
    } catch (error) {
      if (error instanceof Error && 'getStatus' in error) throw error;
      throw new BadRequestException((error as Error).message);
    }
  }
}
